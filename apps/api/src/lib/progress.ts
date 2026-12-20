import { Prisma, type GoalMetric, type GoalPeriod, type ProgressGoal } from '@prisma/client';
import { badgeDefinitions, dayMs, levelProgress, rewards } from './progressPolicy.js';
import { progressWindow, progressZone } from './progressCalendar.js';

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

export async function readBadges(tx: Tx, userId: string, now: Date, zone: string) {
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
      SELECT kind, ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date AS day
      FROM "ProgressEvent" WHERE "userId" = ${userId}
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
  const active =
    row.latest && progressWindow('daily', now, zone).date.getTime() - row.latest.getTime() <= dayMs;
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

export async function xpSummary(tx: Tx, userId: string, now: Date, zone: string) {
  const { start, end } = progressWindow('daily', now, zone);
  const [row] = await tx.$queryRaw<Array<{ total: number; today: number }>>`
    SELECT COALESCE(SUM(xp), 0)::float8 AS total,
      COALESCE(SUM(xp) FILTER (WHERE "createdAt" >= ${start} AND "createdAt" < ${end}), 0)::float8 AS today
    FROM "ProgressEvent" WHERE "userId" = ${userId}
  `;
  const level = levelProgress(row.total);
  return { ...level, leveledUpToday: level.level > levelProgress(row.total - row.today).level };
}

export async function goalProgress(tx: Tx, goal: ProgressGoal, now: Date, zone: string) {
  const { date: startsOn, start, end } = progressWindow(goal.period, now, zone);
  const where = {
    userId: goal.userId,
    kind: goalKinds[goal.metric],
    createdAt: { gte: new Date(Math.max(+start, +goal.activeFrom)), lt: end },
  };
  const previous = new Date(+start - (goal.period === 'daily' ? 1 : 7) * dayMs);
  const [activity, completion] = await Promise.all([
    tx.progressEvent.aggregate({ where, _sum: { units: true }, _count: { _all: true } }),
    tx.goalCompletion.findFirst({
      where: {
        userId: goal.userId,
        period: goal.period,
        metric: goal.metric,
        OR: [
          { startsOn },
          { periodStartsAt: { lt: end }, periodEndsAt: { gt: start } },
          { periodStartsAt: null, startsOn: { gt: previous, lt: end } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  return {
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
  const zone = await progressZone(tx, userId);
  const daily = progressWindow('daily', now, zone);
  const weekly = progressWindow('weekly', now, zone);
  const day = daily.date;
  const key = event.repeatKey === undefined ? sourceId : `${daily.key}:${event.repeatKey}`;
  const policy = rewards[kind];
  const where = { userId, kind };
  // An overlapping prior reward window continues to count after a zone change.
  // Legacy rows used midnight UTC and retain that policy without a backfill.
  const [eligibility] = await tx.$queryRaw<Array<{ count: number; repeated: boolean }>>`
    SELECT COUNT(*)::int AS count,
      COALESCE(BOOL_OR(substring(key FROM 12) = ${event.repeatKey ?? null}::text), false) AS repeated
    FROM "ProgressEvent"
    WHERE "userId" = ${userId} AND kind = ${kind}::"ProgressKind"
      AND day BETWEEN ${new Date(+daily.start - 2 * dayMs)}::date
        AND ${new Date(+daily.end + dayMs)}::date
      AND (
        ("createdAt" >= ${daily.start} AND "createdAt" < ${daily.end})
        OR (
          COALESCE("rewardStartsAt", day::timestamp) < ${daily.end}
          AND COALESCE("rewardEndsAt", day + interval '1 day') > ${daily.start}
        )
      )
  `;
  if (eligibility.count >= policy.cap || eligibility.repeated) return;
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
      rewardStartsAt: daily.start,
      rewardEndsAt: daily.end,
    },
    skipDuplicates: true,
  });
  if (!inserted.count) return;

  const goalMetrics = (Object.keys(goalKinds) as GoalMetric[]).filter(
    (metric) => goalKinds[metric] === kind,
  );
  const completedGoals = await tx.$queryRaw<
    Array<{
      period: GoalPeriod;
      metric: GoalMetric;
      startsOn: Date;
      target: number;
      achieved: number;
      bonusAlreadyEarned: boolean;
    }>
  >`
    WITH active_goals AS (
      SELECT "period", "metric", "target", "activeFrom",
        CASE WHEN "period" = 'daily' THEN ${daily.key}::date ELSE ${weekly.key}::date END AS starts_on,
        CASE WHEN "period" = 'daily' THEN ${daily.start}::timestamp ELSE ${weekly.start}::timestamp END AS starts_at,
        CASE WHEN "period" = 'daily' THEN ${daily.end}::timestamp ELSE ${weekly.end}::timestamp END AS ends_at
      FROM "ProgressGoal"
      WHERE "userId" = ${userId}
        AND "active"
        AND "metric" IN (${Prisma.join(goalMetrics.map((metric) => Prisma.sql`${metric}::"GoalMetric"`))})
    )
    SELECT goal."period", goal."metric", goal."target", goal.starts_on AS "startsOn",
      CASE WHEN goal."metric" = 'studyMinutes' THEN (SUM(event.units) / 60)::int
        ELSE COUNT(*)::int END AS achieved,
      EXISTS (
        SELECT 1 FROM "GoalCompletion" completion
        JOIN "ProgressEvent" award ON award."userId" = completion."userId"
          AND award.kind = 'goal' AND award."sourceId" = completion.id
        WHERE completion."userId" = ${userId} AND completion.period = goal."period"
          AND COALESCE(completion."periodStartsAt", completion."startsOn"::timestamp) < goal.ends_at
          AND COALESCE(completion."periodEndsAt", completion."startsOn" +
            CASE WHEN completion.period = 'daily' THEN interval '1 day' ELSE interval '7 days' END
          ) > goal.starts_at
      ) AS "bonusAlreadyEarned"
    FROM active_goals AS goal
    JOIN "ProgressEvent" AS event ON event."userId" = ${userId}
      AND event.kind = ${kind}::"ProgressKind"
      AND event."createdAt" >= goal.starts_at
      AND event."createdAt" < goal.ends_at
      AND event."createdAt" >= goal."activeFrom"
    WHERE NOT EXISTS (
      SELECT 1 FROM "GoalCompletion" AS prior
      WHERE prior."userId" = ${userId} AND prior."period" = goal."period"
        AND prior."metric" = goal."metric"
        AND (
          prior."startsOn" = goal.starts_on
          OR (
            COALESCE(prior."periodStartsAt", prior."startsOn"::timestamp) < goal.ends_at
            AND COALESCE(prior."periodEndsAt", prior."startsOn" +
              CASE WHEN prior."period" = 'daily' THEN interval '1 day' ELSE interval '7 days' END
            ) > goal.starts_at
          )
        )
    )
    GROUP BY goal."period", goal."metric", goal."target", goal.starts_on, goal.starts_at, goal.ends_at
    HAVING CASE WHEN goal."metric" = 'studyMinutes' THEN (SUM(event.units) / 60)::int
        ELSE COUNT(*)::int END >= goal."target"
    ORDER BY goal."period", goal."metric"
  `;
  if (completedGoals.length) {
    const completions = await tx.goalCompletion.createManyAndReturn({
      data: completedGoals.map(({ bonusAlreadyEarned: _awarded, ...goal }) => {
        const window = goal.period === 'daily' ? daily : weekly;
        return {
          ...goal,
          userId,
          createdAt: now,
          periodStartsAt: window.start,
          periodEndsAt: window.end,
        };
      }),
      select: { id: true, period: true, startsOn: true },
    });
    // Metrics share a single bonus per period, including after a time-zone change.
    const periods = new Set(
      completedGoals.filter((goal) => !goal.bonusAlreadyEarned).map((goal) => goal.period),
    );
    if (periods.size) {
      await tx.progressEvent.createMany({
        data: Array.from(periods, (period) => ({
          userId,
          kind: 'goal' as const,
          key: `${period}:${(period === 'daily' ? daily : weekly).key}`,
          sourceId: completions.find((item) => item.period === period)!.id,
          xp: period === 'daily' ? 25 : 75,
          day,
          createdAt: now,
        })),
        skipDuplicates: true,
      });
    }
  }

  const { achievements } = await readBadges(tx, userId, now, zone);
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
