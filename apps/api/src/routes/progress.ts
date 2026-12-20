import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { goalProgress, lockProgress, readBadges, xpSummary } from '../lib/progress.js';
import { shiftDay } from '@smartstudy-ai/shared';
import { goalLimits } from '../lib/progressPolicy.js';
import { midnightInZone, progressWindow, progressZone } from '../lib/progressCalendar.js';
import { learningAnalytics } from '../lib/progressAnalytics.js';
import { requireAuth, requireOnboarded } from '../middleware/auth.js';

export const progressRouter = Router();
progressRouter.use(
  '/progress',
  requireAuth,
  requireOnboarded,
  rateLimit({
    limit: 180,
    windowMs: 60_000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => req.user!.id,
    message: { success: false, message: 'Too many progress requests. Try again shortly.' },
  }),
);

progressRouter.get('/progress/summary', async (req, res) => {
  const userId = req.user!.id;
  const now = new Date();
  const zone = await progressZone(prisma, userId);
  const day = progressWindow('daily', now, zone);
  const weekWindow = progressWindow('weekly', now, zone);
  const [level, badges, goals, week, recentDays] = await Promise.all([
    xpSummary(prisma, userId, now, zone),
    readBadges(prisma, userId, now, zone),
    prisma.progressGoal.findMany({
      where: { userId },
      orderBy: [{ period: 'asc' }, { metric: 'asc' }],
    }),
    prisma.progressEvent.groupBy({
      by: ['kind'],
      where: { userId, createdAt: { gte: weekWindow.start, lt: weekWindow.end } },
      _count: { _all: true },
    }),
    prisma.$queryRaw<Array<{ day: string }>>`
      SELECT DISTINCT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${zone}, 'YYYY-MM-DD') AS day
      FROM "ProgressEvent"
      WHERE "userId" = ${userId} AND kind IN ('study', 'quiz', 'review')
        AND "createdAt" >= ${midnightInZone(shiftDay(day.key, -29), zone)}
        AND "createdAt" < ${day.end}
      ORDER BY day
    `,
  ]);
  const status = await Promise.all(
    goals.map(async (goal) => {
      const { progress, completion } = await goalProgress(prisma, goal, now, zone);
      return {
        period: goal.period,
        metric: goal.metric,
        target: goal.target,
        active: goal.active,
        progress,
        completion,
      };
    }),
  );
  return res.json({
    success: true,
    data: {
      level,
      ...badges,
      goals: status,
      recentDays: recentDays.map(({ day }) => day),
      today: day.key,
      timeZone: zone,
      weeklyActivities: week
        .filter((row) => row.kind !== 'goal')
        .reduce((sum, row) => sum + row._count._all, 0),
    },
  });
});

progressRouter.get('/progress/history', async (req, res) => {
  const input = z
    .object({
      cursor: z.string().max(100).optional(),
      limit: z.coerce.number().int().min(1).max(50).default(25),
    })
    .safeParse(req.query);
  if (!input.success)
    return res.status(400).json({ success: false, message: 'Invalid history filters.' });
  const userId = req.user!.id;
  const { cursor, limit } = input.data;
  const anchor = cursor
    ? await prisma.progressEvent.findFirst({
        where: { userId, id: cursor },
        select: { id: true, createdAt: true },
      })
    : null;
  if (cursor && !anchor)
    return res.status(404).json({ success: false, message: 'History cursor not found.' });
  const rows = await prisma.progressEvent.findMany({
    where: {
      userId,
      ...(anchor && {
        OR: [
          { createdAt: { lt: anchor.createdAt } },
          { createdAt: anchor.createdAt, id: { lt: anchor.id } },
        ],
      }),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: { id: true, kind: true, xp: true, policy: true, createdAt: true },
  });
  return res.json({
    success: true,
    data: {
      entries: rows.slice(0, limit),
      nextCursor: rows.length > limit ? rows[limit - 1].id : null,
    },
  });
});

progressRouter.get('/progress/goals/history', async (req, res) => {
  const pagination = z
    .object({ page: z.coerce.number().int().min(1).max(1000).default(1) })
    .safeParse(req.query);
  if (!pagination.success)
    return res.status(400).json({ success: false, message: 'Invalid goal history page.' });
  const rows = await prisma.goalCompletion.findMany({
    where: { userId: req.user!.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 26,
    skip: (pagination.data.page - 1) * 25,
    select: {
      id: true,
      period: true,
      metric: true,
      target: true,
      achieved: true,
      startsOn: true,
      createdAt: true,
    },
  });
  return res.json({
    success: true,
    data: { entries: rows.slice(0, 25), hasMore: rows.length > 25 },
  });
});

progressRouter.put('/progress/goals', async (req, res) => {
  const input = z
    .object({
      period: z.enum(['daily', 'weekly']),
      metric: z.enum(['studyMinutes', 'sessions', 'quizzes', 'reviews', 'tasks', 'games']),
      target: z.number().int().min(1),
      active: z.boolean(),
    })
    .strict()
    .safeParse(req.body);
  if (!input.success || input.data.target > goalLimits[input.data.metric][input.data.period]) {
    return res
      .status(400)
      .json({ success: false, message: 'Select a valid goal and target for the period.' });
  }
  const userId = req.user!.id;
  const { period, metric, target, active } = input.data;
  const goal = await prisma.$transaction(async (tx) => {
    await lockProgress(tx, userId);
    const where = { userId_period_metric: { userId, period, metric } };
    const existing = await tx.progressGoal.findUnique({ where });
    if (existing && existing.target === target && existing.active === active) return existing;
    const activeFrom =
      !existing || existing.target !== target || (!existing.active && active)
        ? new Date()
        : existing.activeFrom;
    return tx.progressGoal.upsert({
      where,
      create: { userId, period, metric, target, active, activeFrom },
      update: { target, active, activeFrom },
    });
  });
  return res.json({
    success: true,
    data: { period, metric, target: goal.target, active: goal.active },
  });
});

progressRouter.get('/progress/analytics', async (req, res) => {
  const input = z
    .object({
      range: z.enum(['today', '7d', '30d', '90d', 'all']).default('30d'),
      subjectId: z.string().min(1).max(100).optional(),
    })
    .strict()
    .safeParse(req.query);
  if (!input.success)
    return res.status(400).json({ success: false, message: 'Invalid analytics filters.' });
  const userId = req.user!.id;
  const { range, subjectId } = input.data;
  if (
    subjectId &&
    !(await prisma.subject.findFirst({ where: { id: subjectId, userId }, select: { id: true } }))
  ) {
    return res.status(404).json({ success: false, message: 'Subject not found.' });
  }
  return res.json({ success: true, data: await learningAnalytics(userId, range, subjectId) });
});
