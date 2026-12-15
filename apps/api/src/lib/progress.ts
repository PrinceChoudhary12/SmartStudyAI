import { Prisma, type GoalMetric, type GoalPeriod, type ProgressGoal } from '@prisma/client';
import {
  badgeDefinitions,
  dayMs,
  levelProgress,
  periodStart,
  rewards,
  utcDay,
} from './progressPolicy.js';

// Reward transactions hold one account lock and issue several dependent
// writes. The scoped budget covers the measured remote-database scenario.
export const progressTransactionOptions = { timeout: 9_000 };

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

export async function readBadges(tx: Tx, userId: string, now: Date) {
  const rows = await tx.$queryRaw<
    Array<{
      counts: Record<string, number>;
      longest: number;
      latest: Date | null;
      lastLength: number;
      weekly: number;
      code: string | null;
      unlockedAt: Date | null;
    }>
  >`
    WITH events AS MATERIALIZED (
      SELECT kind, day FROM "ProgressEvent" WHERE "userId" = ${userId}
    ), days AS (
      SELECT DISTINCT day FROM events WHERE kind IN ('study', 'quiz', 'review')
    ), runs AS (
      SELECT day, day - (row_number() OVER (ORDER BY day))::int AS run FROM days
    ), lengths AS (
      SELECT MAX(day) AS last, COUNT(*)::int AS length FROM runs GROUP BY run
    ), counts AS (
      SELECT COALESCE(jsonb_object_agg(kind, tally), '{}'::jsonb) AS counts
      FROM (SELECT kind, COUNT(*)::int AS tally FROM events GROUP BY kind) AS totals
    ), streak AS (
      SELECT COALESCE(MAX(length), 0)::int AS longest, MAX(last) AS latest,
        COALESCE((SELECT length FROM lengths ORDER BY last DESC LIMIT 1), 0)::int AS "lastLength"
      FROM lengths
    ), weekly AS (
      SELECT COUNT(*)::int AS weekly FROM "GoalCompletion" WHERE "userId" = ${userId} AND "period" = 'weekly'
    )
    SELECT counts.counts, streak.*, weekly.weekly, unlock.code, unlock."createdAt" AS "unlockedAt"
    FROM counts CROSS JOIN streak CROSS JOIN weekly
    LEFT JOIN "AchievementUnlock" AS unlock ON unlock."userId" = ${userId}
  `;
  const [row] = rows;
  const active = row.latest && utcDay(now).getTime() - row.latest.getTime() <= dayMs;
  const streak = {
    current: active ? row.lastLength : 0,
    longest: row.longest,
    lastActivityDay: row.latest && dayKey(row.latest),
  };
  const totals = { ...row.counts, streak: streak.longest, weekly: row.weekly } as Record<
    string,
    number
  >;
  const unlocked = new Map(rows.map(({ code, unlockedAt }) => [code, unlockedAt]));
  return {
    streak,
    achievements: badgeDefinitions.map((badge) => ({
      ...badge,
      progress: Math.min(totals[badge.metric] ?? 0, badge.target),
      unlockedAt: unlocked.get(badge.code) ?? null,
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

  const goalMetrics = (Object.keys(goalKinds) as GoalMetric[]).filter(
    (metric) => goalKinds[metric] === kind,
  );
  const dailyStart = dayKey(periodStart('daily', now));
  const weeklyStart = dayKey(periodStart('weekly', now));
  const completedGoals = await tx.$queryRaw<
    Array<{
      period: GoalPeriod;
      metric: GoalMetric;
      startsOn: Date;
      target: number;
      achieved: number;
    }>
  >`
    WITH active_goals AS (
      SELECT "period", "metric", "target", "activeFrom",
        CASE WHEN "period" = 'daily' THEN ${dailyStart}::date ELSE ${weeklyStart}::date END AS starts_on
      FROM "ProgressGoal"
      WHERE "userId" = ${userId}
        AND "active"
        AND "metric" IN (${Prisma.join(goalMetrics.map((metric) => Prisma.sql`${metric}::"GoalMetric"`))})
    )
    SELECT goal."period", goal."metric", goal."target", goal.starts_on AS "startsOn",
      CASE WHEN goal."metric" = 'studyMinutes' THEN (SUM(event.units) / 60)::int
        ELSE COUNT(*)::int END AS achieved
    FROM active_goals AS goal
    JOIN "ProgressEvent" AS event ON event."userId" = ${userId}
      AND event.kind = ${kind}::"ProgressKind"
      AND event.day >= goal.starts_on
      AND event.day < goal.starts_on + CASE WHEN goal."period" = 'daily' THEN 1 ELSE 7 END
      AND event."createdAt" >= goal."activeFrom"
    WHERE NOT EXISTS (
      SELECT 1 FROM "GoalCompletion" AS prior
      WHERE prior."userId" = ${userId} AND prior."period" = goal."period"
        AND prior."metric" = goal."metric" AND prior."startsOn" = goal.starts_on
    )
    GROUP BY goal."period", goal."metric", goal."target", goal.starts_on
    HAVING CASE WHEN goal."metric" = 'studyMinutes' THEN (SUM(event.units) / 60)::int
        ELSE COUNT(*)::int END >= goal."target"
    ORDER BY goal."period", goal."metric"
  `;
  if (completedGoals.length) {
    const completions = await tx.goalCompletion.createManyAndReturn({
      data: completedGoals.map((goal) => ({ ...goal, userId, createdAt: now })),
      select: { id: true, period: true, metric: true, startsOn: true },
    });
    const awards = completedGoals.map(({ period, metric, startsOn }) => ({
      userId,
      kind: 'goal' as const,
      key: `${period}:${dayKey(startsOn)}`,
      sourceId: completions.find((item) => item.period === period && item.metric === metric)!.id,
      xp: period === 'daily' ? 25 : 75,
      day,
      createdAt: now,
    }));
    await tx.progressEvent.createMany({ data: awards, skipDuplicates: true });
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
