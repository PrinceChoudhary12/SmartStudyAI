import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import {
  access,
  blockedIds,
  eligible,
  friendship,
  key,
  mutate,
  newest,
  notify,
  ownProfile,
  page,
  pair,
  peer,
  preferences,
  publicProfile,
  requireCondition,
  throttle,
  involving,
} from '../../lib/community/policy.js';
import { cursor, id, route } from './http.js';

export const social = Router();

social.get(
  '/profile',
  route(async (_req, _res, userId) => {
    const eligibility = await prisma.communityEligibility.findUnique({ where: { userId } });
    const enabled = Boolean(eligibility && !eligibility.suspendedAt);
    return {
      enabled,
      moderator: enabled && Boolean(eligibility?.moderator),
      profile: enabled ? await prisma.communityProfile.findUnique({ where: { userId } }) : null,
    };
  }),
);

social.put(
  '/profile',
  route(async (req, _res, userId) => {
    const data = preferences.parse(req.body);
    return mutate(userId, async (tx) => {
      await throttle(tx, userId, 'profile', 15);
      const existing = await tx.communityProfile.findUnique({ where: { username: data.username } });
      requireCondition(
        !existing || existing.userId === userId,
        409,
        'That username is unavailable.',
      );
      return tx.communityProfile.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
    });
  }),
);

social.get(
  '/discover',
  route(async (req, _res, userId) => {
    await ownProfile(prisma, userId);
    const q = z.string().trim().min(2).max(60).parse(req.query.q);
    const match = { contains: q, mode: 'insensitive' } as const;
    const blocked = await blockedIds(prisma, userId);
    const rows = await prisma.communityProfile.findMany({
      where: {
        userId: { notIn: [userId, ...blocked] },
        discoverable: true,
        user: { communityEligibility: eligible },
        OR: [
          { username: match },
          { displayName: match },
          { interests: match },
          { shareCourse: true, user: { educationProfile: { course: match } } },
          { shareInstitution: true, user: { educationProfile: { institution: match } } },
        ],
      },
      orderBy: { username: 'asc' },
      take: 20,
      select: {
        ...publicProfile,
        shareCourse: true,
        shareInstitution: true,
        friendRequests: true,
        user: { select: { educationProfile: { select: { course: true, institution: true } } } },
      },
    });
    return rows.map(({ user, shareCourse, shareInstitution, ...summary }) => ({
      ...summary,
      course: shareCourse ? user.educationProfile?.course : undefined,
      institution: shareInstitution ? user.educationProfile?.institution : undefined,
    }));
  }),
);

social.get(
  '/connections',
  route(async (req, _res, userId) => {
    await ownProfile(prisma, userId);
    const state = z.enum(['FRIENDS', 'PENDING']).default('FRIENDS').parse(req.query.state);
    const before = cursor(req);
    const where = {
      ...involving(userId),
      state,
      low: { user: { communityEligibility: eligible } },
      high: { user: { communityEligibility: eligible } },
    };
    const boundary = before
      ? await prisma.communityConnection.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    const rows = await prisma.communityConnection.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 21,
      ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
      include: { low: { select: publicProfile }, high: { select: publicProfile } },
    });
    return page(
      rows.map((row) => ({
        id: row.id,
        profile: row.lowId === userId ? row.high : row.low,
        outgoing: row.requestedBy === userId,
        state: row.state,
      })),
    );
  }),
);

social.post(
  '/connections/:id',
  route(async (req, _res, userId) => {
    const otherId = id(req);
    const action = z
      .enum(['request', 'accept', 'decline', 'cancel', 'remove'])
      .parse(req.body?.action);
    return mutate(userId, async (tx) => {
      await ownProfile(tx, userId);
      const ids = pair(userId, otherId);
      const where = { lowId_highId: ids };
      const existing = await tx.communityConnection.findUnique({ where });
      if (action === 'remove' && existing?.state === 'FRIENDS') {
        await tx.communityConnection.delete({ where });
        await tx.communityNotification.deleteMany({
          where: {
            OR: [
              { userId, actorId: otherId },
              { userId: otherId, actorId: userId },
            ],
          },
        });
        return null;
      }
      const profile = await peer(tx, userId, otherId);
      if (action === 'request') {
        if (existing) return { state: existing.state, outgoing: existing.requestedBy === userId };
        requireCondition(profile.discoverable && profile.friendRequests);
        await throttle(tx, userId, 'friend', 10);
        const created = await tx.communityConnection.create({
          data: { ...ids, requestedBy: userId },
        });
        await notify(tx, otherId, userId, 'friend_request', userId, `request:${created.id}`);
        return { state: created.state, outgoing: true };
      }
      if (!existing && action !== 'accept') return null;
      requireCondition(existing);
      if (action === 'accept') {
        if (existing.state === 'FRIENDS') return { state: existing.state };
        requireCondition(existing.requestedBy === otherId);
        await tx.communityConnection.update({ where, data: { state: 'FRIENDS' } });
        await tx.communityNotification.deleteMany({
          where: { userId, key: `request:${existing.id}` },
        });
        await notify(tx, otherId, userId, 'friend_accepted', userId, `accepted:${existing.id}`);
        return { state: 'FRIENDS' };
      }
      requireCondition(
        existing.state === 'PENDING' &&
          ((action === 'cancel' && existing.requestedBy === userId) ||
            (action === 'decline' && existing.requestedBy === otherId)),
      );
      await tx.communityConnection.delete({ where });
      await tx.communityNotification.deleteMany({ where: { key: `request:${existing.id}` } });
      return null;
    });
  }),
);

social.get(
  '/blocks',
  route(async (_req, _res, userId) => {
    await access(prisma, userId);
    const rows = await prisma.communityBlock.findMany({
      where: { blockerId: userId },
      take: 101,
      orderBy: { createdAt: 'desc' },
      select: { blocked: { select: publicProfile } },
    });
    return rows.map((row) => row.blocked);
  }),
);

social.put(
  '/blocks/:id',
  route(async (req, _res, userId) => {
    const otherId = id(req);
    return mutate(userId, async (tx) => {
      await ownProfile(tx, userId);
      requireCondition(userId !== otherId, 400, 'Choose another student.');
      const ids = pair(userId, otherId);
      const where = { blockerId_blockedId: { blockerId: userId, blockedId: otherId } };
      if (await tx.communityBlock.findUnique({ where })) return null;
      // Only existing relationships, shared group partners and visible profiles can be targeted.
      const [connection, profile, group] = await Promise.all([
        tx.communityConnection.findUnique({ where: { lowId_highId: ids } }),
        tx.communityProfile.findFirst({
          where: { userId: otherId, discoverable: true, user: { communityEligibility: eligible } },
        }),
        tx.communityGroup.findFirst({
          where: {
            AND: [
              { memberships: { some: { userId, state: 'ACTIVE' } } },
              { memberships: { some: { userId: otherId, state: 'ACTIVE' } } },
            ],
          },
        }),
      ]);
      requireCondition(connection || profile || group);
      await throttle(tx, userId, 'block', 20);
      requireCondition(
        (await tx.communityBlock.count({ where: { blockerId: userId } })) < 100,
        409,
        'Block list capacity reached.',
      );
      await tx.communityBlock.create({ data: { blockerId: userId, blockedId: otherId } });
      await tx.communityConnection.deleteMany({ where: ids });
      await tx.communityMembership.deleteMany({
        where: {
          state: { in: ['INVITED', 'REQUESTED'] },
          OR: [
            { userId, group: { ownerId: otherId } },
            { userId: otherId, group: { ownerId: userId } },
          ],
        },
      });
      const between = {
        OR: [
          { hostId: userId, guestId: otherId },
          { hostId: otherId, guestId: userId },
        ],
      };
      await tx.communityChallenge.updateMany({
        where: { ...between, state: { in: ['INVITED', 'ACTIVE'] } },
        data: { state: 'CANCELED' },
      });
      await tx.communityActivity.updateMany({
        where: { ...between, canceledAt: null },
        data: { canceledAt: new Date() },
      });
      await tx.communityNotification.deleteMany({
        where: {
          OR: [
            { userId, actorId: otherId },
            { userId: otherId, actorId: userId },
          ],
        },
      });
      return null;
    });
  }),
);

social.delete(
  '/blocks/:id',
  route(async (req, _res, userId) => {
    const blockedId = id(req);
    return mutate(userId, async (tx) => {
      await throttle(tx, userId, 'block', 20);
      await tx.communityBlock.deleteMany({ where: { blockerId: userId, blockedId } });
      return null;
    });
  }),
);

async function conversation(userId: string, conversationId: string) {
  await ownProfile(prisma, userId);
  const row = await prisma.communityConversation.findFirst({
    where: { id: conversationId, ...involving(userId) },
  });
  requireCondition(row);
  return row;
}

social.get(
  '/messages',
  route(async (req, _res, userId) => {
    await ownProfile(prisma, userId);
    const before = cursor(req);
    const where = involving(userId);
    const boundary = before
      ? await prisma.communityConversation.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    const conversations = await prisma.communityConversation.findMany({
      where,
      take: 21,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
    });
    const blocked = await blockedIds(prisma, userId);
    const otherIds = conversations.map((row) => (row.lowId === userId ? row.highId : row.lowId));
    const profiles = await prisma.communityProfile.findMany({
      where: { userId: { in: otherIds, notIn: blocked }, user: { communityEligibility: eligible } },
      select: publicProfile,
    });
    const byId = new Map(profiles.map((profile) => [profile.userId, profile]));
    const result = await Promise.all(
      conversations.map(async (row) => {
        const isLow = row.lowId === userId;
        const otherId = isLow ? row.highId : row.lowId;
        const readAt = isLow ? row.lowReadAt : row.highReadAt;
        const unread = byId.has(otherId)
          ? await prisma.communityMessage.count({
              where: {
                conversationId: row.id,
                senderId: otherId,
                hiddenAt: null,
                ...(readAt && { createdAt: { gt: readAt } }),
              },
            })
          : 0;
        return { id: row.id, updatedAt: row.updatedAt, peer: byId.get(otherId) ?? null, unread };
      }),
    );
    return page(result);
  }),
);

social.put(
  '/messages/with/:id',
  route(async (req, _res, userId) => {
    const otherId = id(req);
    return mutate(userId, async (tx) => {
      const [own, other] = await Promise.all([
        ownProfile(tx, userId),
        friendship(tx, userId, otherId),
      ]);
      requireCondition(own.directMessages && other.directMessages);
      const data = pair(userId, otherId);
      return tx.communityConversation.upsert({
        where: { lowId_highId: data },
        create: data,
        update: {},
        select: { id: true },
      });
    });
  }),
);

social.get(
  '/messages/:id',
  route(async (req, _res, userId) => {
    const row = await conversation(userId, id(req));
    const otherId = row.lowId === userId ? row.highId : row.lowId;
    const blocked = (await blockedIds(prisma, userId)).includes(otherId);
    const other = await prisma.communityProfile.findFirst({
      where: { userId: otherId, user: { communityEligibility: eligible } },
      select: { ...publicProfile, directMessages: true },
    });
    const own = await ownProfile(prisma, userId);
    const connection = await prisma.communityConnection.findUnique({
      where: { lowId_highId: pair(userId, otherId) },
    });
    const before = cursor(req);
    const where = { conversationId: row.id, hiddenAt: null };
    const boundary = before
      ? await prisma.communityMessage.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    const messages = await prisma.communityMessage.findMany({
      where,
      orderBy: [...newest],
      take: 21,
      ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
      select: { id: true, text: true, senderId: true, createdAt: true },
    });
    return {
      ...page(
        messages.map(({ senderId, ...message }) => ({ ...message, mine: senderId === userId })),
      ),
      canSend: Boolean(
        !blocked && other?.directMessages && own.directMessages && connection?.state === 'FRIENDS',
      ),
    };
  }),
);

social.post(
  '/messages/:id',
  route(async (req, _res, userId) => {
    const conversationId = id(req);
    const { text, requestKey } = z
      .object({ text: z.string().trim().min(1).max(2000), requestKey: key })
      .strict()
      .parse(req.body);
    return mutate(userId, async (tx) => {
      const row = await tx.communityConversation.findFirst({
        where: { id: conversationId, ...involving(userId) },
      });
      requireCondition(row);
      const otherId = row.lowId === userId ? row.highId : row.lowId;
      const [own, other] = await Promise.all([
        ownProfile(tx, userId),
        friendship(tx, userId, otherId),
      ]);
      requireCondition(own.directMessages && other.directMessages);
      const existing = await tx.communityMessage.findUnique({
        where: {
          conversationId_senderId_requestKey: { conversationId, senderId: userId, requestKey },
        },
      });
      if (existing) {
        requireCondition(existing.text === text, 409, 'This message request was already used.');
        return { id: existing.id };
      }
      await throttle(tx, userId, 'message', 60);
      const created = await tx.communityMessage.create({
        data: { conversationId, senderId: userId, requestKey, text },
      });
      await tx.communityConversation.update({
        where: { id: conversationId },
        data: { updatedAt: created.createdAt },
      });
      // A thread has one current notification. Actual unread message counts are per participant.
      await tx.communityNotification.deleteMany({
        where: { userId: otherId, key: `thread:${conversationId}` },
      });
      await notify(tx, otherId, userId, 'message', conversationId, `thread:${conversationId}`);
      return { id: created.id };
    });
  }),
);

social.put(
  '/messages/:id/read',
  route(async (req, _res, userId) => {
    const conversationId = id(req);
    const messageId = z
      .object({ messageId: z.string().min(1).max(64) })
      .strict()
      .parse(req.body).messageId;
    return mutate(userId, async (tx) => {
      const row = await tx.communityConversation.findFirst({
        where: { id: conversationId, ...involving(userId) },
      });
      requireCondition(row);
      const message = await tx.communityMessage.findFirst({
        where: { id: messageId, conversationId },
        select: { createdAt: true },
      });
      requireCondition(message);
      const low = row.lowId === userId;
      const prior = low ? row.lowReadAt : row.highReadAt;
      if (!prior || prior < message.createdAt) {
        await tx.communityConversation.update({
          where: { id: row.id },
          data: {
            updatedAt: row.updatedAt,
            ...(low ? { lowReadAt: message.createdAt } : { highReadAt: message.createdAt }),
          },
        });
        await tx.communityNotification.updateMany({
          where: {
            userId,
            key: `thread:${conversationId}`,
            createdAt: { lte: message.createdAt },
            readAt: null,
          },
          data: { readAt: new Date() },
        });
      }
      return null;
    });
  }),
);
