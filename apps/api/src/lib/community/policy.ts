import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../prisma.js';

export type Tx = Prisma.TransactionClient;
export const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
export const key = z.string().uuid();
export const eligible = {
  is: { suspendedAt: null },
} satisfies Prisma.CommunityEligibilityNullableRelationFilter;
export const publicProfile = {
  userId: true,
  username: true,
  displayName: true,
  bio: true,
  interests: true,
} satisfies Prisma.CommunityProfileSelect;
export const preferences = z
  .object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z][a-z0-9_]{2,23}$/),
    displayName: z.string().trim().min(2).max(60),
    bio: z.string().trim().max(280).default(''),
    interests: z.string().trim().max(120).default(''),
    discoverable: z.boolean().default(false),
    friendRequests: z.boolean().default(false),
    directMessages: z.boolean().default(false),
    groupInvitations: z.boolean().default(false),
    challengeInvitations: z.boolean().default(false),
    leaderboard: z.boolean().default(false),
    shareCourse: z.boolean().default(false),
    shareInstitution: z.boolean().default(false),
    notifications: z.boolean().default(true),
  })
  .strict();

export class CommunityError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function requireCondition(
  condition: unknown,
  status = 404,
  message = 'Community record unavailable.',
): asserts condition {
  if (!condition) throw new CommunityError(status, message);
}

export const pair = (left: string, right: string) =>
  left < right ? { lowId: left, highId: right } : { lowId: right, highId: left };
export const involving = (userId: string) => ({ OR: [{ lowId: userId }, { highId: userId }] });
export const newest = [{ createdAt: 'desc' }, { id: 'desc' }] as const;

export function page<T extends { id: string }>(rows: T[], size = 20) {
  return { items: rows.slice(0, size), next: rows.length > size ? rows[size - 1].id : null };
}

export async function access(db: Tx, userId: string) {
  const entry = await db.communityEligibility.findUnique({ where: { userId } });
  requireCondition(
    entry && !entry.suspendedAt,
    403,
    'Community access requires an operator-approved adult account.',
  );
  return entry;
}

export async function ownProfile(db: Tx, userId: string) {
  await access(db, userId);
  const profile = await db.communityProfile.findUnique({ where: { userId } });
  requireCondition(profile, 403, 'Set up your community profile first.');
  return profile;
}

export function mutate<T>(userId: string, callback: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    // One lock orders community writes, eligibility checks, membership changes and block enforcement.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(8042509)`;
    await access(tx, userId);
    return callback(tx);
  });
}

export async function throttle(tx: Tx, userId: string, scope: string, max: number) {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const writes = await tx.communityWrite.count({
    where: { userId, scope, createdAt: { gte: since } },
  });
  requireCondition(writes < max, 429, 'Community rate limit reached. Try again later.');
  await tx.communityWrite.create({ data: { userId, scope } });
}

export async function blockedIds(db: Tx, userId: string) {
  const rows = await db.communityBlock.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
  });
  return rows.map((row) => (row.blockerId === userId ? row.blockedId : row.blockerId));
}

export async function peer(db: Tx, userId: string, otherId: string) {
  requireCondition(userId !== otherId, 400, 'Choose another student.');
  const [profile, blocked] = await Promise.all([
    db.communityProfile.findFirst({
      where: { userId: otherId, user: { communityEligibility: eligible } },
    }),
    db.communityBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: otherId },
          { blockerId: otherId, blockedId: userId },
        ],
      },
    }),
  ]);
  requireCondition(profile && !blocked);
  return profile;
}

export async function friendship(db: Tx, userId: string, otherId: string) {
  const [profile, connection] = await Promise.all([
    peer(db, userId, otherId),
    db.communityConnection.findUnique({ where: { lowId_highId: pair(userId, otherId) } }),
  ]);
  requireCondition(connection?.state === 'FRIENDS');
  return profile;
}

export async function notify(
  tx: Tx,
  userId: string,
  actorId: string | null,
  kind: string,
  targetId: string,
  eventKey: string,
) {
  const recipient = await tx.communityProfile.findFirst({
    where: { userId, user: { communityEligibility: eligible } },
  });
  if (!recipient?.notifications || (actorId && (await blockedIds(tx, userId)).includes(actorId)))
    return;
  await tx.communityNotification.upsert({
    where: { userId_key: { userId, key: eventKey } },
    update: {},
    create: { userId, actorId, kind, targetId, key: eventKey },
  });
}
