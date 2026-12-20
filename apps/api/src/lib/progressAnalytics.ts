import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';
import { dayInZone, localToUtc, shiftDay } from '@smartstudy-ai/shared';

export type Range = 'today' | '7d' | '30d' | '90d' | 'all';

export function analyticsWindow(range: Range, now: Date, zone = 'UTC') {
  const nextDay = shiftDay(dayInZone(now.toISOString(), zone), 1);
  const midnight = (day: string) => new Date(localToUtc(day + 'T00:00', zone, false));
  const days = { today: 1, '7d': 7, '30d': 30, '90d': 90 } as const;
  return {
    end: midnight(nextDay),
    start: range === 'all' ? null : midnight(shiftDay(nextDay, -days[range])),
    bucket: range === 'all' ? 'month' : 'day',
  };
}

export async function learningAnalytics(userId: string, range: Range, subjectId?: string) {
  const preferences = await prisma.notificationPreferences.findUnique({
    where: { userId },
    select: { timeZone: true },
  });
  const zone = preferences?.timeZone ?? 'UTC';
  const window = analyticsWindow(range, new Date(), zone);
  // Prisma stores these timestamps without a PostgreSQL time-zone annotation.
  const localAt = Prisma.sql`(at AT TIME ZONE 'UTC' AT TIME ZONE ${zone})`;
  const start = window.start ? Prisma.sql`AND at >= ${window.start}` : Prisma.empty;
  const subject = subjectId ? Prisma.sql`AND "subjectId" = ${subjectId}` : Prisma.empty;
  // Historical sessions, quizzes and games keep their original records. Flashcard
  // frequency uses deduplicated due reviews because V6 only stored lifetime counters.
  const [aggregates, quizHistory, gameHistory, bests, subjects, gameTrends, revision] =
    await Promise.all([
      prisma.$queryRaw<
        Array<{
          metric: string;
          label: string;
          key: string | null;
          count: number;
          total: number;
          average: number | null;
        }>
      >`
      WITH activity AS (
        SELECT 'study' AS kind, "subjectId", COALESCE("endedAt", "createdAt") AS at, "durationSeconds" AS value
        FROM "StudySession" WHERE "userId" = ${userId} AND completed AND "sessionType" = 'focus'
        UNION ALL
        SELECT 'quiz', q."subjectId", a."createdAt", a.percentage FROM "QuizAttempt" a
        JOIN "Quiz" q ON q.id = a."quizId" WHERE a."userId" = ${userId} AND a."completedAt" IS NOT NULL
        UNION ALL
        SELECT 'review', "subjectId", "createdAt", 1 FROM "ProgressEvent" WHERE "userId" = ${userId} AND kind = 'review'
        UNION ALL
        SELECT 'game', NULL, "createdAt", 1 FROM "BrainGymResult" WHERE "userId" = ${userId}
        UNION ALL
        SELECT 'xp', "subjectId", "createdAt", xp FROM "ProgressEvent" WHERE "userId" = ${userId}
        UNION ALL
        SELECT 'goal', NULL, "createdAt", 1 FROM "GoalCompletion" WHERE "userId" = ${userId}
      ), filtered AS (
        SELECT kind, "subjectId", at, value FROM activity WHERE at < ${window.end} ${start} ${subject}
      )
      SELECT 'total' AS metric, kind AS label, NULL::text AS key, COUNT(*)::float8 AS count,
        SUM(value)::float8 AS total, AVG(value)::float8 AS average
      FROM filtered GROUP BY kind
      UNION ALL
      SELECT 'trend', kind, to_char(date_trunc(${window.bucket}::text, ${localAt}), 'YYYY-MM-DD'),
        COUNT(*)::float8, SUM(value)::float8, AVG(value)::float8
      FROM filtered WHERE kind <> 'game' GROUP BY kind, 3
      UNION ALL
      SELECT 'subject', kind, "subjectId", COUNT(*)::float8, SUM(value)::float8, AVG(value)::float8
      FROM filtered WHERE kind IN ('study', 'quiz', 'review') GROUP BY kind, "subjectId"
      UNION ALL
      SELECT 'best', 'quiz', NULL, COUNT(*)::float8, MAX(value)::float8, NULL
      FROM filtered WHERE kind = 'quiz' HAVING COUNT(*) > 0
      UNION ALL
      SELECT 'days', 'activity', NULL, COUNT(DISTINCT ${localAt}::date)::float8, 0, NULL
      FROM filtered WHERE kind IN ('study', 'quiz', 'review')
      ORDER BY metric, key, label
    `,
      prisma.quizAttempt.findMany({
        where: {
          userId,
          completedAt: { not: null },
          createdAt: { gte: window.start ?? undefined, lt: window.end },
          quiz: { subjectId },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 30,
        select: {
          id: true,
          score: true,
          totalPoints: true,
          percentage: true,
          createdAt: true,
          quiz: { select: { title: true, subjectId: true } },
        },
      }),
      subjectId
        ? []
        : prisma.brainGymResult.findMany({
            where: { userId, createdAt: { gte: window.start ?? undefined, lt: window.end } },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 30,
            select: {
              id: true,
              gameType: true,
              difficulty: true,
              score: true,
              accuracy: true,
              durationMs: true,
              reactionAverageMs: true,
              createdAt: true,
            },
          }),
      subjectId
        ? []
        : prisma.brainGymResult.groupBy({
            by: ['gameType', 'difficulty'],
            where: { userId },
            _max: { score: true },
            _count: { _all: true },
          }),
      prisma.subject.findMany({
        where: { userId },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      subjectId
        ? []
        : prisma.$queryRaw<
            Array<{
              game: string;
              difficulty: string;
              bucket: string;
              average: number;
              reactionMs: number | null;
            }>
          >`
      SELECT "gameType"::text AS game, difficulty::text, to_char(date_trunc(${window.bucket}::text, ${localAt}), 'YYYY-MM-DD') AS bucket,
        AVG(score)::float8 AS average, AVG("reactionAverageMs")::float8 AS "reactionMs"
      FROM (SELECT "gameType", difficulty, "createdAt" AS at, score, "reactionAverageMs"
        FROM "BrainGymResult" WHERE "userId" = ${userId}) games
      WHERE at < ${window.end} ${start}
      GROUP BY "gameType", difficulty, 3
      ORDER BY bucket DESC, game, difficulty LIMIT 90
    `,
      prisma.$queryRaw<Array<{ id: string; question: string; quiz: string; misses: number }>>`
      WITH attempts AS (
        SELECT a.answers, a."quizId", a."createdAt" AS at, q.title, q."subjectId"
        FROM "QuizAttempt" a JOIN "Quiz" q ON q.id = a."quizId"
        WHERE a."userId" = ${userId} AND q."ownerId" = ${userId} AND a."completedAt" IS NOT NULL
      )
      SELECT q.id, q."questionText" AS question, a.title AS quiz, COUNT(*)::int AS misses
      FROM attempts a
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.answers) = 'array' THEN a.answers ELSE '[]'::jsonb END) answer
      JOIN "QuizQuestion" q ON q.id = answer->>'questionId' AND q."quizId" = a."quizId"
      WHERE answer->'isCorrect' = 'false'::jsonb AND at < ${window.end} ${start} ${subject}
      GROUP BY q.id, q."questionText", a.title ORDER BY misses DESC, q.id LIMIT 8
    `,
    ]);
  return {
    range,
    window,
    aggregates,
    quizHistory,
    gameHistory,
    bests,
    subjects,
    gameTrends,
    revision,
  };
}
