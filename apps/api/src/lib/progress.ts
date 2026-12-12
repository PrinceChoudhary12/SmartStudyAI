import type { GoalMetric, Prisma, ProgressGoal } from '@prisma/client';
import {
  badgeDefinitions,
  dayMs,
  levelProgress,
  periodStart,
  rewards,
  utcDay,
} from './progressPolicy.js';

type Tx = Prisma.TransactionClient;
type Kind = keyof typeof rewards;
const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const goalKinds: Record<GoalMetric, Kind> = {
  studyMinutes: 'study',
  sessions: 'study',
  quizzes: 'quiz',
  reviews: 'review',
  tasks: 'task',
  games: 'game',
};

export async function lockProgress(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
}

export async function streakSummary(tx: Tx, userId: string, now: Date) {
  const [row] = await tx.$queryRaw<
    Array<{ longest: number; latest: Date | null; lastLength: number }>
  >`
    WITH days AS (
      SELECT DISTINCT "day" FROM "ProgressEvent"
      WHERE "userId" = ${userId} AND kind IN ('study', 'quiz', 'review')
    ), runs AS (
      SELECT "day", "day" - (row_number() OVER (ORDER BY "day"))::int AS run FROM days
    ), lengths AS (
      SELECT MAX("day") AS last, COUNT(*)::int AS length FROM runs GROUP BY run
    )
    SELECT COALESCE(MAX(length),0)::int AS longest, MAX(last) AS latest,
      COALESCE((SELECT length FROM lengths ORDER BY last DESC LIMIT 1),0)::int AS "lastLength"
    FROM lengths
  `;
  const active = row.latest && utcDay(now).getTime() - row.latest.getTime() <= dayMs;
  return {
    current: active ? row.lastLength : 0,
    longest: row.longest,
    lastActivityDay: row.latest && dayKey(row.latest),
  };
}

export async function readBadges(tx: Tx, userId: string, now: Date) {
  const [counts, streak, weekly, unlocked] = await Promise.all([
    tx.progressEvent.groupBy({ by: ['kind'], where: { userId }, _count: { _all: true } }),
    streakSummary(tx, userId, now),
    tx.goalCompletion.count({ where: { userId, period: 'weekly' } }),
    tx.achievementUnlock.findMany({ where: { userId } }),
  ]);
  const totals = new Map<string, number>(counts.map(({ kind, _count }) => [kind, _count._all]));
  totals.set('streak', streak.longest);
  totals.set('weekly', weekly);
  const unlocks = new Map(unlocked.map((badge) => [badge.code, badge.createdAt]));
  return {
    streak,
    achievements: badgeDefinitions.map((badge) => ({
      ...badge,
      progress: Math.min(totals.get(badge.metric) ?? 0, badge.target),
      unlockedAt: unlocks.get(badge.code) ?? null,
    })),
  };
}

export async function xpSummary(tx: Tx, userId: string, now: Date) {
  const [row] = await tx.$queryRaw<Array<{ total: number; today: number }>>`
    SELECT COALESCE(SUM(xp), 0)::float8 AS total,
      COALESCE(SUM(xp) FILTER (WHERE "day" = ${utcDay(now)}::date), 0)::float8 AS today
    FROM "ProgressEvent" WHERE "userId" = ${userId}
  `;
  const level = levelProgress(row.total);
  return { ...level, leveledUpToday: level.level > levelProgress(row.total - row.today).level };
}

export async function goalProgress(tx: Tx, goal: ProgressGoal, now: Date) {
  const startsOn = periodStart(goal.period, now);
  const end = new Date(startsOn.getTime() + (goal.period === 'daily' ? 1 : 7) * dayMs);
  const where = {
    userId: goal.userId,
    kind: goalKinds[goal.metric],
    day: { gte: startsOn, lt: end },
    createdAt: { gte: goal.activeFrom },
  };
  const [activity, completion] = await Promise.all([
    tx.progressEvent.aggregate({ where, _sum: { units: true }, _count: { _all: true } }),
    tx.goalCompletion.findUnique({
      where: {
        userId_period_metric_startsOn: {
          userId: goal.userId,
          period: goal.period,
          metric: goal.metric,
          startsOn,
        },
      },
    }),
  ]);
  return {
    startsOn,
    completion,
    progress:
      goal.metric === 'studyMinutes'
        ? Math.floor((activity._sum.units ?? 0) / 60)
        : activity._count._all,
  };
}

// Call under the account row lock in the same transaction as the source mutation.
export async function recordProgress(
  tx: Tx,
  event: {
    userId: string;
    kind: Kind;
    sourceId: string;
    repeatKey?: string;
    subjectId?: string | null;
    units?: number;
    now: Date;
    bonus?: boolean;
    verifiedStart?: Date;
  },
) {
  const { userId, kind, sourceId, now } = event;
  const day = utcDay(now);
  const key = event.repeatKey === undefined ? sourceId : `${dayKey(day)}:${event.repeatKey}`;
  const policy = rewards[kind];
  const where = { userId, kind };
  const today = await tx.progressEvent.count({ where: { ...where, day } });
  if (today >= policy.cap) return;
  if (
    event.verifiedStart &&
    (await tx.progressEvent.findFirst({
      where: { ...where, createdAt: { gt: event.verifiedStart } },
      select: { id: true },
    }))
  )
    return;

  const inserted = await tx.progressEvent.createMany({
    data: {
      ...where,
      day,
      key,
      sourceId,
      units: event.units ?? 1,
      subjectId: event.subjectId,
      xp: policy.xp + (kind === 'quiz' && event.bonus ? 5 : 0),
      createdAt: now,
    },
    skipDuplicates: true,
  });
  if (!inserted.count) return;

  const goals = await tx.progressGoal.findMany({ where: { userId, active: true } });
  for (const goal of goals.filter((item) => goalKinds[item.metric] === kind)) {
    const snapshot = await goalProgress(tx, goal, now);
    if (snapshot.completion || snapshot.progress < goal.target) continue;
    const completion = await tx.goalCompletion.create({
      data: {
        userId,
        period: goal.period,
        metric: goal.metric,
        startsOn: snapshot.startsOn,
        target: goal.target,
        achieved: snapshot.progress,
        createdAt: now,
      },
    });
    await tx.progressEvent.createMany({
      data: {
        userId,
        kind: 'goal',
        key: `${goal.period}:${dayKey(snapshot.startsOn)}`,
        sourceId: completion.id,
        xp: goal.period === 'daily' ? 25 : 75,
        day,
        createdAt: now,
      },
      skipDuplicates: true,
    });
  }

  const { achievements } = await readBadges(tx, userId, now);
  const newlyUnlocked = achievements.filter(
    (badge) => !badge.unlockedAt && badge.progress >= badge.target,
  );
  if (newlyUnlocked.length) {
    await tx.achievementUnlock.createMany({
      data: newlyUnlocked.map(({ code }) => ({ userId, code, createdAt: now })),
      skipDuplicates: true,
    });
  }
}
