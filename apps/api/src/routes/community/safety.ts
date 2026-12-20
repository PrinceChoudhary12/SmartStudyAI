import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { periodStart } from '../../lib/progressPolicy.js';
import {
  access,
  blockedIds,
  eligible,
  identifier,
  involving,
  mutate,
  newest,
  notify,
  ownProfile,
  page,
  peer,
  requireCondition,
  throttle,
} from '../../lib/community/policy.js';
import { membership } from './groups.js';
import { cursor, id, route } from './http.js';

export const safety = Router();

safety.get(
  '/notifications',
  route(async (req, _res, userId) => {
    const entry = await prisma.communityEligibility.findUnique({ where: { userId } });
    if (!entry || entry.suspendedAt) return { items: [], next: null, unread: 0 };
    const where = {
      userId,
      OR: [{ actorId: null }, { actorId: { notIn: await blockedIds(prisma, userId) } }],
    };
    const before = cursor(req);
    const boundary = before
      ? await prisma.communityNotification.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    const [rows, unread] = await Promise.all([
      prisma.communityNotification.findMany({
        where,
        take: 21,
        orderBy: [...newest],
        ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
        select: { id: true, kind: true, targetId: true, createdAt: true, readAt: true },
      }),
      prisma.communityNotification.count({ where: { ...where, readAt: null } }),
    ]);
    return { ...page(rows), unread };
  }),
);

safety.put(
  '/notifications/read-all',
  route(async (_req, _res, userId) =>
    mutate(userId, async (tx) => {
      await tx.communityNotification.updateMany({
        where: { userId, readAt: null },
        data: { readAt: new Date() },
      });
      return null;
    }),
  ),
);

safety.put(
  '/notifications/:id/read',
  route(async (req, _res, userId) => {
    const notificationId = id(req);
    return mutate(userId, async (tx) => {
      await tx.communityNotification.updateMany({
        where: { userId, id: notificationId, readAt: null },
        data: { readAt: new Date() },
      });
      return null;
    });
  }),
);

safety.get(
  '/leaderboard',
  route(async (req, _res, userId) => {
    const profile = await ownProfile(prisma, userId);
    const { period, group, offset } = z
      .object({
        period: z.enum(['week', 'month']).default('week'),
        group: identifier.optional(),
        offset: z.coerce.number().int().min(0).max(10000).default(0),
      })
      .parse(req.query);
    if (group) await membership(prisma, group, userId);
    if (!profile.leaderboard) return { items: [], next: null };
    const blocked = await blockedIds(prisma, userId);
    const scope = group
      ? { memberships: { some: { groupId: group, state: 'ACTIVE' as const } } }
      : {
          OR: [
            { userId },
            { connectionsLow: { some: { highId: userId, state: 'FRIENDS' as const } } },
            { connectionsHigh: { some: { lowId: userId, state: 'FRIENDS' as const } } },
          ],
        };
    const profiles = await prisma.communityProfile.findMany({
      where: {
        ...scope,
        leaderboard: true,
        userId: { notIn: blocked },
        user: { communityEligibility: eligible },
      },
      select: { userId: true, username: true, displayName: true },
    });
    const now = new Date();
    const day =
      period === 'week'
        ? periodStart('weekly', now)
        : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const end =
      period === 'week'
        ? new Date(day.getTime() + 7 * 86400000)
        : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const totals = await prisma.progressEvent.groupBy({
      by: ['userId'],
      where: {
        userId: { in: profiles.map((row) => row.userId) },
        createdAt: { gte: day, lt: end },
      },
      _sum: { xp: true },
    });
    const scores = new Map(totals.map((row) => [row.userId, row._sum.xp ?? 0]));
    const ordered = profiles
      .map((row) => ({ ...row, xp: scores.get(row.userId) ?? 0 }))
      .filter((row) => row.xp > 0)
      .sort((a, b) => b.xp - a.xp || a.username.localeCompare(b.username));
    let rank = 0;
    const ranked = ordered.map((row, index) => {
      if (index === 0 || row.xp !== ordered[index - 1].xp) rank = index + 1;
      return { ...row, rank };
    });
    return {
      items: ranked.slice(offset, offset + 20),
      next: ranked.length > offset + 20 ? offset + 20 : null,
    };
  }),
);

const reportInput = z
  .object({
    targetType: z.enum(['profile', 'message', 'post', 'resource']),
    targetId: identifier,
    category: z.enum(['harassment', 'spam', 'unsafe_content', 'impersonation', 'other']),
    details: z.string().trim().max(500).default(''),
  })
  .strict();

safety.post(
  '/reports',
  route(async (req, _res, userId) => {
    const input = reportInput.parse(req.body);
    return mutate(userId, async (tx) => {
      await ownProfile(tx, userId);
      const prior = await tx.communityReport.findUnique({
        where: {
          reporterId_targetType_targetId: {
            reporterId: userId,
            targetType: input.targetType,
            targetId: input.targetId,
          },
        },
        select: { id: true, status: true },
      });
      if (prior) return prior;
      let subjectId: string;
      let evidence: string;
      if (input.targetType === 'message') {
        const row = await tx.communityMessage.findFirst({
          where: { id: input.targetId, senderId: { not: userId }, conversation: involving(userId) },
        });
        requireCondition(row);
        subjectId = row.senderId;
        evidence = row.text;
      } else if (input.targetType === 'profile') {
        const relation = await tx.communityConnection.findFirst({
          where: { AND: [involving(userId), involving(input.targetId)] },
        });
        const blocked = await tx.communityBlock.findUnique({
          where: { blockerId_blockedId: { blockerId: userId, blockedId: input.targetId } },
        });
        const shared = await tx.communityGroup.findFirst({
          where: {
            archivedAt: null,
            AND: [
              { memberships: { some: { userId, state: 'ACTIVE' } } },
              { memberships: { some: { userId: input.targetId, state: 'ACTIVE' } } },
            ],
          },
        });
        const row =
          relation || blocked || shared
            ? await tx.communityProfile.findUnique({ where: { userId: input.targetId } })
            : await peer(tx, userId, input.targetId);
        requireCondition(
          row && (relation || blocked || shared || row.discoverable) && input.targetId !== userId,
        );
        subjectId = row.userId;
        evidence = [row.username, row.displayName, row.bio, row.interests].join('\n');
      } else {
        const row =
          input.targetType === 'post'
            ? await tx.communityPost.findFirst({
                where: { id: input.targetId, hiddenAt: null, authorId: { not: userId } },
              })
            : await tx.communityResource.findFirst({
                where: { id: input.targetId, hiddenAt: null, authorId: { not: userId } },
              });
        requireCondition(row);
        await membership(tx, row.groupId, userId);
        requireCondition(!(await blockedIds(tx, userId)).includes(row.authorId));
        subjectId = row.authorId;
        evidence =
          'title' in row
            ? [row.title, row.text, row.url].filter(Boolean).join('\n').slice(0, 3500)
            : row.text;
      }
      await throttle(tx, userId, 'report', 6);
      return tx.communityReport.create({
        data: { ...input, reporterId: userId, subjectId, evidence },
        select: { id: true, status: true },
      });
    });
  }),
);

safety.get(
  '/reports',
  route(async (req, _res, userId) => {
    await ownProfile(prisma, userId);
    const where = { reporterId: userId };
    const before = cursor(req);
    const boundary = before
      ? await prisma.communityReport.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    return page(
      await prisma.communityReport.findMany({
        where,
        orderBy: [...newest],
        take: 21,
        ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
        select: { id: true, category: true, targetType: true, status: true, createdAt: true },
      }),
    );
  }),
);

safety.get(
  '/moderation',
  route(async (req, _res, userId) => {
    requireCondition(
      (await access(prisma, userId)).moderator,
      403,
      'Community moderator access required.',
    );
    const where = {
      status: z.enum(['OPEN', 'ACTIONED', 'DISMISSED']).default('OPEN').parse(req.query.status),
    };
    const before = cursor(req);
    const boundary = before
      ? await prisma.communityReport.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    return page(
      await prisma.communityReport.findMany({
        where,
        orderBy: [...newest],
        take: 21,
        ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
        select: {
          id: true,
          targetType: true,
          targetId: true,
          evidence: true,
          details: true,
          category: true,
          status: true,
          createdAt: true,
          action: { select: { action: true, reason: true, createdAt: true } },
        },
      }),
    );
  }),
);

safety.put(
  '/moderation/:id',
  route(async (req, _res, userId) => {
    const reportId = id(req);
    const { action, reason } = z
      .object({
        action: z.enum(['dismiss', 'hide', 'suspend']),
        reason: z.string().trim().min(5).max(500),
      })
      .strict()
      .parse(req.body);
    return mutate(userId, async (tx) => {
      requireCondition(
        (await access(tx, userId)).moderator,
        403,
        'Community moderator access required.',
      );
      const report = await tx.communityReport.findUnique({
        where: { id: reportId },
        include: { action: true },
      });
      requireCondition(report && report.subjectId !== userId && report.reporterId !== userId);
      if (report.action) {
        requireCondition(
          report.action.action === action,
          409,
          'This report already has a decision.',
        );
        return { status: report.status };
      }
      if (action === 'suspend') {
        const subject = await tx.communityEligibility.findUnique({
          where: { userId: report.subjectId },
        });
        requireCondition(
          subject && !subject.moderator,
          403,
          'A moderator account requires operator review.',
        );
        await tx.communityEligibility.update({
          where: { userId: report.subjectId },
          data: { suspendedAt: new Date() },
        });
        await tx.communityNotification.deleteMany({
          where: { OR: [{ userId: report.subjectId }, { actorId: report.subjectId }] },
        });
      }
      if (action === 'hide') {
        requireCondition(
          report.targetType !== 'profile',
          400,
          'Choose a supported profile moderation action.',
        );
        const where = { id: report.targetId };
        const data = { hiddenAt: new Date() };
        if (report.targetType === 'message') await tx.communityMessage.updateMany({ where, data });
        if (report.targetType === 'post') await tx.communityPost.updateMany({ where, data });
        if (report.targetType === 'resource')
          await tx.communityResource.updateMany({ where, data });
      }
      const status = action === 'dismiss' ? 'DISMISSED' : 'ACTIONED';
      await tx.communityReport.update({
        where: { id: reportId },
        data: { status, action: { create: { moderatorId: userId, action, reason } } },
      });
      await notify(
        tx,
        report.reporterId,
        null,
        'report_reviewed',
        report.id,
        `report:${report.id}`,
      );
      return { status };
    });
  }),
);
