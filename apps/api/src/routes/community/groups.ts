import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import {
  blockedIds,
  eligible,
  friendship,
  identifier,
  mutate,
  newest,
  notify,
  ownProfile,
  page,
  publicProfile,
  requireCondition,
  throttle,
  type Tx,
} from '../../lib/community/policy.js';
import { cursor, id, route } from './http.js';

export const groups = Router();
const fields = z
  .object({
    name: z.string().trim().min(3).max(80),
    description: z.string().trim().max(500),
    category: z.string().trim().min(2).max(80),
    topic: z.string().trim().max(100).nullable().default(null),
    policy: z.enum(['INVITE_ONLY', 'APPROVAL']).default('INVITE_ONLY'),
    maxMembers: z.number().int().min(2).max(30).default(12),
  })
  .strict();

export const memberKey = (groupId: string, userId: string) => ({
  groupId_userId: { groupId, userId },
});

export async function membership(tx: Tx, groupId: string, userId: string) {
  const member = await tx.communityMembership.findFirst({
    where: {
      groupId,
      userId,
      state: 'ACTIVE',
      group: { archivedAt: null },
      profile: { user: { communityEligibility: eligible } },
    },
  });
  requireCondition(member);
  return member;
}

function moderate(role: string) {
  requireCondition(
    role === 'OWNER' || role === 'MODERATOR',
    403,
    'Group moderation permission required.',
  );
}

groups.get(
  '/groups',
  route(async (req, _res, userId) => {
    await ownProfile(prisma, userId);
    const scope = z.enum(['mine', 'discover']).default('mine').parse(req.query.scope);
    const blocked = await blockedIds(prisma, userId);
    const where =
      scope === 'mine'
        ? { archivedAt: null, memberships: { some: { userId } } }
        : {
            archivedAt: null,
            policy: 'APPROVAL' as const,
            ownerId: { notIn: [userId, ...blocked] },
            owner: { user: { communityEligibility: eligible } },
            memberships: { none: { userId } },
          };
    const before = cursor(req);
    const boundary = before
      ? await prisma.communityGroup.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    const rows = await prisma.communityGroup.findMany({
      where,
      take: 21,
      orderBy: [...newest],
      ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        topic: true,
        policy: true,
        maxMembers: true,
        memberships: { where: { userId }, select: { role: true, state: true } },
      },
    });
    return page(rows);
  }),
);

groups.post(
  '/groups',
  route(async (req, _res, userId) => {
    const data = fields.parse(req.body);
    return mutate(userId, async (tx) => {
      await ownProfile(tx, userId);
      await throttle(tx, userId, 'group_create', 5);
      return tx.communityGroup.create({
        data: {
          ...data,
          ownerId: userId,
          memberships: { create: { userId, role: 'OWNER', state: 'ACTIVE' } },
        },
        select: { id: true },
      });
    });
  }),
);

groups.get(
  '/groups/:id',
  route(async (req, _res, userId) => {
    const groupId = id(req);
    await ownProfile(prisma, userId);
    const mine = await membership(prisma, groupId, userId);
    const blocked = await blockedIds(prisma, userId);
    const row = await prisma.communityGroup.findUnique({
      where: { id: groupId },
      select: {
        id: true,
        name: true,
        description: true,
        topic: true,
        category: true,
        policy: true,
        maxMembers: true,
        memberships: {
          where: {
            userId: { notIn: blocked },
            profile: { user: { communityEligibility: eligible } },
            ...(mine.role === 'MEMBER' && { state: 'ACTIVE' as const }),
          },
          orderBy: { createdAt: 'asc' },
          take: 90,
          select: { state: true, role: true, profile: { select: publicProfile } },
        },
      },
    });
    return { ...row, role: mine.role };
  }),
);

groups.put(
  '/groups/:id',
  route(async (req, _res, userId) => {
    const groupId = id(req);
    const data = fields.parse(req.body);
    return mutate(userId, async (tx) => {
      const mine = await membership(tx, groupId, userId);
      moderate(mine.role);
      requireCondition(
        (await tx.communityMembership.count({ where: { groupId, state: 'ACTIVE' } })) <=
          data.maxMembers,
        409,
        'Capacity is smaller than current membership.',
      );
      await tx.communityGroup.update({ where: { id: groupId }, data });
      return null;
    });
  }),
);

groups.post(
  '/groups/:id/archive',
  route(async (req, _res, userId) => {
    const groupId = id(req);
    z.object({ confirmed: z.literal(true) })
      .strict()
      .parse(req.body);
    return mutate(userId, async (tx) => {
      const group = await tx.communityGroup.findFirst({ where: { id: groupId, ownerId: userId } });
      requireCondition(group);
      if (group.archivedAt) return null;
      await tx.communityGroup.update({ where: { id: groupId }, data: { archivedAt: new Date() } });
      await tx.communityNotification.deleteMany({
        where: {
          targetId: groupId,
          kind: { in: ['group_invite', 'group_membership', 'group_request'] },
        },
      });
      return null;
    });
  }),
);

groups.post(
  '/groups/:id/membership',
  route(async (req, _res, userId) => {
    const groupId = id(req);
    const { action, studentId } = z
      .object({
        action: z.enum([
          'request',
          'accept',
          'decline',
          'leave',
          'invite',
          'approve',
          'reject',
          'remove',
          'promote',
          'demote',
          'transfer',
        ]),
        studentId: identifier.optional(),
      })
      .strict()
      .parse(req.body);
    return mutate(userId, async (tx) => {
      await ownProfile(tx, userId);
      const group = await tx.communityGroup.findFirst({ where: { id: groupId, archivedAt: null } });
      requireCondition(group);
      const mine = await tx.communityMembership.findUnique({ where: memberKey(groupId, userId) });
      if (action === 'leave' || action === 'decline') {
        if (!mine) return null;
        requireCondition(
          mine.role !== 'OWNER',
          409,
          'Transfer ownership or archive the group before leaving.',
        );
        requireCondition(action !== 'decline' || mine.state === 'INVITED');
        await tx.communityMembership.delete({ where: memberKey(groupId, userId) });
        await tx.communityNotification.deleteMany({
          where: { targetId: groupId, OR: [{ userId }, { actorId: userId }] },
        });
        return null;
      }
      if (action === 'request') {
        if (mine) return { state: mine.state };
        requireCondition(
          group.policy === 'APPROVAL' && !(await blockedIds(tx, userId)).includes(group.ownerId),
        );
        await ownProfile(tx, group.ownerId);
        await throttle(tx, userId, 'group_request', 10);
        requireCondition(
          (await tx.communityMembership.count({ where: { groupId, state: 'REQUESTED' } })) < 30,
          409,
          'The group has reached its pending request limit.',
        );
        const entry = await tx.communityMembership.create({
          data: { groupId, userId, state: 'REQUESTED' },
        });
        await notify(
          tx,
          group.ownerId,
          userId,
          'group_request',
          groupId,
          `join:${groupId}:${userId}:${entry.createdAt.getTime()}`,
        );
        return { state: entry.state };
      }
      if (action === 'accept') {
        if (mine?.state === 'ACTIVE') return { state: mine.state };
        requireCondition(
          mine?.state === 'INVITED' && !(await blockedIds(tx, userId)).includes(group.ownerId),
        );
        await friendship(tx, userId, group.ownerId);
        requireCondition(
          (await tx.communityMembership.count({ where: { groupId, state: 'ACTIVE' } })) <
            group.maxMembers,
          409,
          'The group is full.',
        );
        await tx.communityMembership.update({
          where: memberKey(groupId, userId),
          data: { state: 'ACTIVE' },
        });
        await tx.communityNotification.deleteMany({
          where: { userId, targetId: groupId, kind: 'group_invite' },
        });
        return { state: 'ACTIVE' };
      }
      requireCondition(studentId && studentId !== userId, 400, 'Choose another group participant.');
      requireCondition(mine?.state === 'ACTIVE');
      moderate(mine.role);
      const where = memberKey(groupId, studentId);
      const target = await tx.communityMembership.findUnique({ where });
      if (action === 'invite') {
        requireCondition(
          mine.role === 'OWNER',
          403,
          'Only the group owner can send friend invitations.',
        );
        const invited = await friendship(tx, userId, studentId);
        requireCondition(invited.groupInvitations);
        if (target) return { state: target.state };
        await throttle(tx, userId, 'group_invite', 15);
        requireCondition(
          (await tx.communityMembership.count({ where: { groupId, state: 'INVITED' } })) < 30,
          409,
          'The group has reached its pending invitation limit.',
        );
        const entry = await tx.communityMembership.create({
          data: { groupId, userId: studentId, state: 'INVITED' },
        });
        await notify(
          tx,
          studentId,
          userId,
          'group_invite',
          groupId,
          `invite:${groupId}:${entry.createdAt.getTime()}`,
        );
        return { state: entry.state };
      }
      requireCondition(
        target && target.role !== 'OWNER' && (mine.role === 'OWNER' || target.role === 'MEMBER'),
      );
      if (action === 'approve') {
        if (target.state === 'ACTIVE') return { state: target.state };
        requireCondition(
          target.state === 'REQUESTED' &&
            !(await blockedIds(tx, userId)).includes(studentId) &&
            !(await blockedIds(tx, group.ownerId)).includes(studentId),
        );
        await ownProfile(tx, studentId);
        requireCondition(
          (await tx.communityMembership.count({ where: { groupId, state: 'ACTIVE' } })) <
            group.maxMembers,
          409,
          'The group is full.',
        );
        await tx.communityMembership.update({ where, data: { state: 'ACTIVE' } });
        await notify(
          tx,
          studentId,
          userId,
          'group_membership',
          groupId,
          `approved:${groupId}:${target.createdAt.getTime()}`,
        );
        return { state: 'ACTIVE' };
      }
      if (action === 'reject' || action === 'remove') {
        requireCondition(action === 'remove' || target.state === 'REQUESTED');
        await tx.communityMembership.delete({ where });
        await tx.communityNotification.deleteMany({
          where: { targetId: groupId, OR: [{ userId: studentId }, { actorId: studentId }] },
        });
        if (action === 'reject')
          await notify(
            tx,
            studentId,
            userId,
            'group_declined',
            groupId,
            `declined:${groupId}:${target.createdAt.getTime()}`,
          );
        return null;
      }
      requireCondition(
        mine.role === 'OWNER' && target.state === 'ACTIVE',
        403,
        'Only an owner can assign group roles.',
      );
      await ownProfile(tx, studentId);
      requireCondition(!(await blockedIds(tx, userId)).includes(studentId));
      if (action === 'transfer') {
        await tx.communityMembership.update({
          where: memberKey(groupId, userId),
          data: { role: 'MEMBER' },
        });
        await tx.communityGroup.update({ where: { id: groupId }, data: { ownerId: studentId } });
      }
      await tx.communityMembership.update({
        where,
        data: {
          role: action === 'transfer' ? 'OWNER' : action === 'promote' ? 'MODERATOR' : 'MEMBER',
        },
      });
      return null;
    });
  }),
);

groups.get(
  '/groups/:id/posts',
  route(async (req, _res, userId) => {
    const groupId = id(req);
    await membership(prisma, groupId, userId);
    const parentId =
      typeof req.query.thread === 'undefined' ? null : identifier.parse(req.query.thread);
    const authorId = { notIn: await blockedIds(prisma, userId) };
    if (parentId)
      requireCondition(
        await prisma.communityPost.findFirst({
          where: { id: parentId, groupId, parentId: null, hiddenAt: null, authorId },
        }),
      );
    const where = {
      groupId,
      parentId,
      hiddenAt: null,
      authorId,
      author: { user: { communityEligibility: eligible } },
    };
    const before = cursor(req);
    const boundary = before
      ? await prisma.communityPost.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    return page(
      await prisma.communityPost.findMany({
        where,
        take: 21,
        orderBy: [...newest],
        ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
        select: {
          id: true,
          parentId: true,
          text: true,
          createdAt: true,
          updatedAt: true,
          author: { select: publicProfile },
        },
      }),
    );
  }),
);

groups.post(
  '/groups/:id/posts',
  route(async (req, _res, userId) => {
    const groupId = id(req);
    const { text, parentId } = z
      .object({ text: z.string().trim().min(1).max(2000), parentId: identifier.optional() })
      .strict()
      .parse(req.body);
    return mutate(userId, async (tx) => {
      await membership(tx, groupId, userId);
      if (parentId)
        requireCondition(
          await tx.communityPost.findFirst({
            where: {
              id: parentId,
              groupId,
              parentId: null,
              hiddenAt: null,
              authorId: { notIn: await blockedIds(tx, userId) },
              author: { user: { communityEligibility: eligible } },
            },
          }),
        );
      await throttle(tx, userId, 'post', 30);
      return tx.communityPost.create({
        data: { groupId, authorId: userId, parentId, text },
        select: { id: true },
      });
    });
  }),
);

groups.patch(
  '/groups/:group/posts/:id',
  route(async (req, _res, userId) => {
    const groupId = id(req, 'group');
    const postId = id(req);
    const { text } = z
      .object({ text: z.string().trim().min(1).max(2000) })
      .strict()
      .parse(req.body);
    return mutate(userId, async (tx) => {
      await membership(tx, groupId, userId);
      const result = await tx.communityPost.updateMany({
        where: { id: postId, groupId, authorId: userId, hiddenAt: null },
        data: { text },
      });
      requireCondition(result.count);
      return null;
    });
  }),
);

groups.get(
  '/groups/:id/resources',
  route(async (req, _res, userId) => {
    const groupId = id(req);
    await membership(prisma, groupId, userId);
    const where = {
      groupId,
      hiddenAt: null,
      authorId: { notIn: await blockedIds(prisma, userId) },
      author: { user: { communityEligibility: eligible } },
    };
    const before = cursor(req);
    const boundary = before
      ? await prisma.communityResource.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    return page(
      await prisma.communityResource.findMany({
        where,
        take: 21,
        orderBy: [...newest],
        ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
        select: {
          id: true,
          title: true,
          text: true,
          url: true,
          createdAt: true,
          author: { select: publicProfile },
        },
      }),
    );
  }),
);

groups.post(
  '/groups/:id/resources',
  route(async (req, _res, userId) => {
    const groupId = id(req);
    const { title, text, url, noteId } = z
      .object({
        title: z.string().trim().min(2).max(100),
        text: z.string().trim().max(3500).default(''),
        url: z
          .string()
          .max(500)
          .url()
          .refine((value) => {
            const parsed = new URL(value);
            return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
          })
          .optional(),
        noteId: identifier.optional(),
        confirmed: z.literal(true),
      })
      .strict()
      .parse(req.body);
    return mutate(userId, async (tx) => {
      await membership(tx, groupId, userId);
      const note = noteId ? await tx.note.findFirst({ where: { id: noteId, userId } }) : null;
      if (noteId) requireCondition(note);
      const shared = note ? note.content.trim().slice(0, 3500) : text;
      requireCondition(shared || url, 400, 'Add a summary, saved note, or HTTPS resource.');
      await throttle(tx, userId, 'resource', 15);
      return tx.communityResource.create({
        data: { groupId, authorId: userId, title, text: shared, url },
        select: { id: true },
      });
    });
  }),
);

groups.delete(
  '/groups/:group/:kind/:id',
  route(async (req, _res, userId) => {
    const groupId = id(req, 'group');
    const targetId = id(req);
    const kind = z.enum(['posts', 'resources']).parse(req.params.kind);
    return mutate(userId, async (tx) => {
      const mine = await membership(tx, groupId, userId);
      const where = { id: targetId, groupId, ...(mine.role === 'MEMBER' && { authorId: userId }) };
      const data = { hiddenAt: new Date() };
      const result =
        kind === 'posts'
          ? await tx.communityPost.updateMany({ where, data })
          : await tx.communityResource.updateMany({ where, data });
      requireCondition(result.count);
      return null;
    });
  }),
);

groups.get(
  '/groups/:id/shareable-notes',
  route(async (req, _res, userId) => {
    await membership(prisma, id(req), userId);
    return prisma.note.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: { id: true, title: true },
    });
  }),
);
