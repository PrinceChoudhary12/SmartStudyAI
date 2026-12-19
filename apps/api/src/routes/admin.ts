import { Router, type Request, type Response, type NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { comparePassword } from '../lib/auth.js';
import { env } from '../config/env.js';
import { event, operationalMetrics } from '../lib/telemetry.js';
import { requireAuth } from '../middleware/auth.js';
import { newest, page, requireCondition } from '../lib/community/policy.js';
import { route, cursor, id } from './community/http.js';

export const adminRouter = Router();
adminRouter.use('/admin', requireAuth);
adminRouter.get(
  '/admin/access',
  route(async (_req, _res, userId) => ({
    administrator: Boolean(
      await prisma.operatorAccount.findFirst({
        where: { userId, administrator: true, restrictedAt: null },
        select: { userId: true },
      }),
    ),
  })),
);

adminRouter.use(
  '/admin',
  routeAdmin,
  rateLimit({
    windowMs: 60_000,
    limit: 90,
    keyGenerator: (req) => req.user!.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }),
);

async function routeAdmin(req: Request, res: Response, next: NextFunction) {
  const role = await prisma.operatorAccount.findFirst({
    where: { userId: req.user!.id, administrator: true, restrictedAt: null },
    select: { userId: true },
  });
  if (!role)
    return res.status(403).json({ success: false, message: 'Administrator access required.' });
  return next();
}

const sinceDays = (n: number) => new Date(Date.now() - n * 86_400_000);
adminRouter.get(
  '/admin/overview',
  route(async () => {
    const day = sinceDays(1);
    const week = sinceDays(7);
    const month = sinceDays(30);
    const [
      accounts,
      registeredToday,
      registeredWeek,
      focusActive,
      communityApproved,
      openReports,
      restricted,
      ai,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: day } } }),
      prisma.user.count({ where: { createdAt: { gte: week } } }),
      prisma.$queryRaw<
        { total: number }[]
      >`SELECT COUNT(DISTINCT "userId")::int AS total FROM "StudySession" WHERE "completed" AND "createdAt" >= ${month}`,
      prisma.communityEligibility.count({ where: { suspendedAt: null } }),
      prisma.communityReport.count({ where: { status: 'OPEN' } }),
      prisma.operatorAccount.count({ where: { restrictedAt: { not: null } } }),
      prisma.aiRequest.groupBy({
        by: ['state'],
        where: { createdAt: { gte: day } },
        _count: { _all: true },
      }),
    ]);
    return {
      accounts,
      registeredToday,
      registeredWeek,
      focusActive: focusActive[0]?.total ?? 0,
      communityApproved,
      openReports,
      restricted,
      communityEnabled: env.COMMUNITY_ENABLED,
      ai: ai.map((item) => ({ state: item.state, count: item._count._all })),
      process: operationalMetrics(),
    };
  }),
);

adminRouter.get(
  '/admin/accounts',
  route(async (req) => {
    const search = z.string().trim().min(2).max(120).parse(req.query.q);
    const match = { contains: search, mode: 'insensitive' } as const;
    const where = { OR: [{ name: match }, { email: match }] };
    const before = cursor(req);
    if (before)
      requireCondition(
        await prisma.user.findFirst({ where: { ...where, id: before }, select: { id: true } }),
      );
    return page(
      await prisma.user.findMany({
        where,
        take: 21,
        orderBy: [...newest],
        ...(before && { cursor: { id: before }, skip: 1 }),
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          operatorAccount: { select: { administrator: true, restrictedAt: true } },
          communityEligibility: { select: { grantedAt: true, suspendedAt: true, moderator: true } },
        },
      }),
    );
  }),
);

adminRouter.get(
  '/admin/audit',
  route(async (req) => {
    const before = cursor(req);
    if (before)
      requireCondition(
        await prisma.operatorAudit.findUnique({ where: { id: before }, select: { id: true } }),
      );
    const [administration, moderation] = await Promise.all([
      prisma.operatorAudit.findMany({
        take: 21,
        orderBy: [...newest],
        ...(before && { cursor: { id: before }, skip: 1 }),
      }),
      prisma.communityModerationAction.findMany({
        take: 20,
        orderBy: [...newest],
        select: { id: true, reportId: true, action: true, reason: true, createdAt: true },
      }),
    ]);
    return { administration: page(administration), moderation };
  }),
);

adminRouter.use(
  '/admin',
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 8,
    skip: (req) => req.method === 'GET',
    keyGenerator: (req) => req.user!.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }),
);

const sensitive = z
  .object({
    action: z.enum([
      'approve_adult',
      'suspend_community',
      'restrict_account',
      'restore_account',
      'restore_content',
    ]),
    reason: z.string().trim().min(8).max(280),
    confirmed: z.literal(true),
    password: z.string().min(8).max(128),
    adultVerified: z.literal(true).optional(),
  })
  .strict();

adminRouter.put(
  '/admin/actions/:id',
  route(async (req, _res, userId) => {
    const targetId = id(req);
    const input = sensitive.parse(req.body);
    const operator = await prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    const verified =
      operator &&
      Buffer.byteLength(input.password) <= 72 &&
      (await comparePassword(input.password, operator.passwordHash));
    if (!verified) event('warn', 'admin_reauthentication_failed');
    requireCondition(verified, 403, 'Administrator password confirmation failed.');
    // Same advisory lock as community mutations, including the operator CLI.
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(8042509)`;
      const role = await tx.operatorAccount.findFirst({
        where: { userId, administrator: true, restrictedAt: null },
      });
      requireCondition(role, 403, 'Administrator access required.');
      if (input.action === 'restore_content') {
        const report = await tx.communityReport.findUnique({
          where: { id: targetId },
          include: { action: true },
        });
        requireCondition(
          report?.action?.action === 'hide',
          409,
          'A recorded hide decision is required.',
        );
        const prior = await tx.operatorAudit.findFirst({
          where: { targetId, action: 'restore_content' },
        });
        if (prior) return { changed: false };
        const where = { id: report.targetId, hiddenAt: { not: null } };
        const data = { hiddenAt: null };
        const restored =
          report.targetType === 'message'
            ? await tx.communityMessage.updateMany({ where, data })
            : report.targetType === 'post'
              ? await tx.communityPost.updateMany({ where, data })
              : report.targetType === 'resource'
                ? await tx.communityResource.updateMany({ where, data })
                : { count: 0 };
        requireCondition(restored.count, 409, 'Reported content is no longer restorable.');
      } else {
        const target = await tx.user.findUnique({
          where: { id: targetId },
          select: { operatorAccount: true, communityEligibility: true },
        });
        requireCondition(target);
        requireCondition(
          !target.operatorAccount?.administrator && targetId !== userId,
          403,
          'Administrator accounts are managed offline.',
        );
        if (input.action === 'approve_adult') {
          requireCondition(
            !target.operatorAccount?.restrictedAt && !target.communityEligibility?.moderator,
            403,
            'Restricted and moderator accounts require separate operator review.',
          );
          requireCondition(input.adultVerified, 400, 'Confirm adult eligibility verification.');
          if (target.communityEligibility && !target.communityEligibility.suspendedAt)
            return { changed: false };
          await tx.communityEligibility.upsert({
            where: { userId: targetId },
            update: { suspendedAt: null },
            create: { userId: targetId },
          });
        } else if (input.action === 'suspend_community') {
          if (!target.communityEligibility || target.communityEligibility.suspendedAt)
            return { changed: false };
          requireCondition(
            !target.communityEligibility.moderator,
            403,
            'Moderator grants are managed offline.',
          );
          await tx.communityEligibility.update({
            where: { userId: targetId },
            data: { suspendedAt: new Date() },
          });
          await tx.communityNotification.deleteMany({
            where: { OR: [{ userId: targetId }, { actorId: targetId }] },
          });
        } else {
          const restrict = input.action === 'restrict_account';
          requireCondition(
            !target.communityEligibility?.moderator,
            403,
            'Moderator accounts are managed offline.',
          );
          if (restrict === Boolean(target.operatorAccount?.restrictedAt)) return { changed: false };
          const restrictedAt = restrict ? new Date() : null;
          await tx.operatorAccount.upsert({
            where: { userId: targetId },
            update: { restrictedAt },
            create: { userId: targetId, restrictedAt },
          });
          await tx.user.update({
            where: { id: targetId },
            data: { sessionVersion: { increment: 1 } },
          });
          if (restrict) {
            await tx.communityEligibility.updateMany({
              where: { userId: targetId, suspendedAt: null },
              data: { suspendedAt: restrictedAt },
            });
            await tx.communityNotification.deleteMany({
              where: { OR: [{ userId: targetId }, { actorId: targetId }] },
            });
          }
        }
      }
      await tx.operatorAudit.create({
        data: { actorId: userId, targetId, action: input.action, reason: input.reason },
      });
      return { changed: true };
    });
    if (result.changed) event('info', 'administrator_action', { action: input.action });
    return result;
  }),
);
