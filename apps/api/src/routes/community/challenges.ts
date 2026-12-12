import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createNumberPuzzles } from '@smartstudy-ai/shared';
import { prisma } from '../../lib/prisma.js';
import {
  blockedIds,
  eligible,
  friendship,
  identifier,
  key,
  mutate,
  newest,
  notify,
  ownProfile,
  page,
  peer,
  publicProfile,
  requireCondition,
  throttle,
  type Tx,
} from '../../lib/community/policy.js';
import { cursor, id, route } from './http.js';
import { membership } from './groups.js';

export const challenges = Router();
const question = z.object({
  prompt: z.string().min(1).max(2000),
  options: z.array(z.string().min(1).max(500)).min(2).max(8),
  answer: z.string(),
  points: z.number().int().positive().max(100),
});
const snapshot = z.array(question).min(1).max(20);
const quizChoice = z
  .object({
    guestId: identifier,
    groupId: identifier.optional(),
    requestKey: key,
    kind: z.literal('QUIZ'),
    quizId: identifier,
  })
  .strict();
const numberChoice = z
  .object({
    guestId: identifier,
    groupId: identifier.optional(),
    requestKey: key,
    kind: z.literal('NUMBER_SEQUENCE'),
    difficulty: z.enum(['easy', 'medium', 'hard']),
  })
  .strict();
const participants = (userId: string) => ({ OR: [{ hostId: userId }, { guestId: userId }] });

async function partner(
  db: Tx,
  userId: string,
  otherId: string,
  groupId: string | null | undefined,
) {
  if (!groupId) return friendship(db, userId, otherId);
  const [profile] = await Promise.all([
    peer(db, userId, otherId),
    membership(db, groupId, userId),
    membership(db, groupId, otherId),
  ]);
  return profile;
}

challenges.get(
  '/challenge-quizzes',
  route(async (_req, _res, userId) => {
    await ownProfile(prisma, userId);
    return prisma.quiz.findMany({
      where: { ownerId: userId, questions: { some: {} } },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: { id: true, title: true },
    });
  }),
);

challenges.get(
  '/challenges',
  route(async (req, _res, userId) => {
    await ownProfile(prisma, userId);
    const groupId = req.query.group ? identifier.parse(req.query.group) : undefined;
    if (groupId) await membership(prisma, groupId, userId);
    const blocked = await blockedIds(prisma, userId);
    const where = {
      ...participants(userId),
      groupId,
      hostId: { notIn: blocked },
      guestId: { notIn: blocked },
      host: { user: { communityEligibility: eligible } },
      guest: { user: { communityEligibility: eligible } },
      AND: [
        {
          OR: [
            { groupId: null },
            {
              group: {
                archivedAt: null,
                memberships: { some: { userId, state: 'ACTIVE' as const } },
              },
            },
          ],
        },
      ],
    };
    const before = cursor(req);
    const boundary = before
      ? await prisma.communityChallenge.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    const rows = await prisma.communityChallenge.findMany({
      where,
      take: 21,
      orderBy: [...newest],
      ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
      select: {
        id: true,
        kind: true,
        state: true,
        groupId: true,
        expiresAt: true,
        title: true,
        host: { select: publicProfile },
        guest: { select: publicProfile },
      },
    });
    return page(
      rows.map((row) => ({
        ...row,
        expired: row.expiresAt <= new Date() && ['INVITED', 'ACTIVE'].includes(row.state),
      })),
    );
  }),
);

challenges.post(
  '/challenges',
  route(async (req, _res, userId) => {
    const input = z.discriminatedUnion('kind', [quizChoice, numberChoice]).parse(req.body);
    return mutate(userId, async (tx) => {
      const own = await ownProfile(tx, userId);
      const invited = await partner(tx, userId, input.guestId, input.groupId);
      requireCondition(own.challengeInvitations && invited.challengeInvitations);
      const existing = await tx.communityChallenge.findUnique({
        where: { hostId_requestKey: { hostId: userId, requestKey: input.requestKey } },
      });
      if (existing) {
        requireCondition(
          existing.kind === input.kind &&
            existing.guestId === input.guestId &&
            existing.groupId === (input.groupId ?? null),
          409,
          'This challenge request was already used.',
        );
        return { id: existing.id };
      }
      await throttle(tx, userId, 'challenge', 12);
      let title: string;
      let questions: z.infer<typeof snapshot>;
      if (input.kind === 'QUIZ') {
        const quiz = await tx.quiz.findFirst({
          where: { id: input.quizId, ownerId: userId },
          include: { questions: { orderBy: [{ order: 'asc' }, { id: 'asc' }], take: 21 } },
        });
        requireCondition(quiz);
        title = quiz.title;
        const result = snapshot.safeParse(
          quiz.questions.map((item) => ({
            prompt: item.questionText,
            options: item.questionType === 'true_false' ? ['true', 'false'] : item.options,
            answer: String(item.correctAnswer),
            points: item.points,
          })),
        );
        requireCondition(
          result.success &&
            result.data.every(
              (item) =>
                new Set(item.options).size === item.options.length &&
                item.options.includes(item.answer),
            ),
          400,
          'Choose a quiz with one to twenty valid questions.',
        );
        questions = result.data;
      } else {
        title = `Number Sequence · ${input.difficulty}`;
        questions = createNumberPuzzles(randomInt(1, 0x7fffffff), input.difficulty, 5).map(
          (puzzle) => ({
            prompt: `${puzzle.sequence.join(', ')}, ?`,
            options: puzzle.options.map(String),
            answer: String(puzzle.answer),
            points: 1,
          }),
        );
      }
      const row = await tx.communityChallenge.create({
        data: {
          hostId: userId,
          guestId: input.guestId,
          groupId: input.groupId,
          title,
          kind: input.kind,
          snapshot: questions,
          requestKey: input.requestKey,
          expiresAt: new Date(Date.now() + 7 * 86400000),
        },
        select: { id: true },
      });
      await notify(tx, input.guestId, userId, 'challenge_invite', row.id, `challenge:${row.id}`);
      return row;
    });
  }),
);

async function readChallenge(db: Tx, userId: string, challengeId: string) {
  const row = await db.communityChallenge.findFirst({
    where: { id: challengeId, ...participants(userId) },
    include: { attempts: { select: { userId: true, score: true, total: true, createdAt: true } } },
  });
  requireCondition(row);
  await partner(db, userId, row.hostId === userId ? row.guestId : row.hostId, row.groupId);
  return row;
}

challenges.get(
  '/challenges/:id',
  route(async (req, _res, userId) => {
    await ownProfile(prisma, userId);
    const row = await readChallenge(prisma, userId, id(req));
    const expired = row.expiresAt <= new Date() && ['ACTIVE', 'INVITED'].includes(row.state);
    const complete = row.state === 'COMPLETE';
    const questions =
      !expired &&
      row.state === 'ACTIVE' &&
      !row.attempts.some((attempt) => attempt.userId === userId)
        ? snapshot
            .parse(row.snapshot)
            .map(({ prompt, options, points }) => ({ prompt, options, points }))
        : [];
    const attempts = row.attempts
      .filter((attempt) => complete || attempt.userId === userId)
      .map(({ userId: participant, ...attempt }) => ({ ...attempt, mine: participant === userId }));
    const tied = complete && attempts[0]?.score === attempts[1]?.score;
    return {
      id: row.id,
      title: row.title,
      kind: row.kind,
      host: row.hostId === userId,
      state: expired ? 'EXPIRED' : row.state,
      expiresAt: row.expiresAt,
      questions,
      attempts,
      tied,
    };
  }),
);

challenges.put(
  '/challenges/:id',
  route(async (req, _res, userId) => {
    const challengeId = id(req);
    const action = z
      .object({ action: z.enum(['accept', 'decline', 'cancel']) })
      .strict()
      .parse(req.body).action;
    return mutate(userId, async (tx) => {
      const row = await readChallenge(tx, userId, challengeId);
      const state = action === 'accept' ? 'ACTIVE' : action === 'decline' ? 'DECLINED' : 'CANCELED';
      requireCondition(userId === (action === 'cancel' ? row.hostId : row.guestId));
      if (row.state === state) return { state };
      requireCondition(
        row.expiresAt > new Date() &&
          (row.state === 'INVITED' ||
            (action === 'cancel' && row.state === 'ACTIVE' && !row.attempts.length)),
        409,
        'This challenge no longer accepts that action.',
      );
      if (action === 'accept') {
        const [host, guest] = await Promise.all([
          ownProfile(tx, row.hostId),
          ownProfile(tx, row.guestId),
        ]);
        requireCondition(host.challengeInvitations && guest.challengeInvitations);
      }
      await tx.communityChallenge.update({ where: { id: row.id }, data: { state } });
      await tx.communityNotification.deleteMany({ where: { key: `challenge:${row.id}` } });
      return { state };
    });
  }),
);

challenges.post(
  '/challenges/:id/attempt',
  route(async (req, _res, userId) => {
    const challengeId = id(req);
    const answers = z
      .object({ answers: z.array(z.string().max(500)).min(1).max(20) })
      .strict()
      .parse(req.body).answers;
    return mutate(userId, async (tx) => {
      const row = await readChallenge(tx, userId, challengeId);
      const existing = row.attempts.find((attempt) => attempt.userId === userId);
      if (existing) return { score: existing.score, total: existing.total };
      requireCondition(
        row.state === 'ACTIVE' && row.expiresAt > new Date(),
        409,
        'This challenge is not accepting attempts.',
      );
      const questions = snapshot.parse(row.snapshot);
      requireCondition(
        answers.length === questions.length &&
          questions.every((item, i) => item.options.includes(answers[i])),
        400,
        'Choose one valid option for every question.',
      );
      const score = questions.reduce(
        (sum, item, i) => sum + (item.answer === answers[i] ? item.points : 0),
        0,
      );
      const total = questions.reduce((sum, item) => sum + item.points, 0);
      await tx.communityChallengeAttempt.create({ data: { challengeId, userId, score, total } });
      if (row.attempts.length === 1) {
        await tx.communityChallenge.update({
          where: { id: challengeId },
          data: { state: 'COMPLETE' },
        });
        await notify(
          tx,
          row.hostId === userId ? row.guestId : row.hostId,
          userId,
          'challenge_result',
          challengeId,
          `result:${challengeId}`,
        );
      }
      return { score, total };
    });
  }),
);

challenges.get(
  '/activities',
  route(async (req, _res, userId) => {
    await ownProfile(prisma, userId);
    const blocked = await blockedIds(prisma, userId);
    const groupId = req.query.group ? identifier.parse(req.query.group) : undefined;
    if (groupId) await membership(prisma, groupId, userId);
    const where = {
      ...participants(userId),
      groupId,
      hostId: { notIn: blocked },
      guestId: { notIn: blocked },
      host: { user: { communityEligibility: eligible } },
      guest: { user: { communityEligibility: eligible } },
      AND: [
        {
          OR: [
            { groupId: null },
            {
              group: {
                archivedAt: null,
                memberships: { some: { userId, state: 'ACTIVE' as const } },
              },
            },
          ],
        },
      ],
    };
    const before = cursor(req);
    const boundary = before
      ? await prisma.communityActivity.findFirst({ where: { ...where, id: before } })
      : null;
    if (before) requireCondition(boundary);
    const rows = await prisma.communityActivity.findMany({
      where,
      take: 21,
      orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
      ...(boundary && { cursor: { id: boundary.id }, skip: 1 }),
      select: {
        id: true,
        groupId: true,
        topic: true,
        startsAt: true,
        minutes: true,
        accepted: true,
        hostDoneAt: true,
        guestDoneAt: true,
        canceledAt: true,
        host: { select: publicProfile },
        guest: { select: publicProfile },
      },
    });
    return page(rows);
  }),
);

challenges.post(
  '/activities',
  route(async (req, _res, userId) => {
    const input = z
      .object({
        guestId: identifier,
        groupId: identifier.optional(),
        topic: z.string().trim().min(2).max(100),
        startsAt: z.string().datetime(),
        minutes: z.number().int().min(5).max(120),
      })
      .strict()
      .parse(req.body);
    const startsAt = new Date(input.startsAt);
    return mutate(userId, async (tx) => {
      const own = await ownProfile(tx, userId);
      const invited = await partner(tx, userId, input.guestId, input.groupId);
      requireCondition(own.groupInvitations && invited.groupInvitations);
      requireCondition(
        startsAt.getTime() > Date.now() && startsAt.getTime() < Date.now() + 30 * 86400000,
        400,
        'Choose a start time within the next 30 days.',
      );
      const prior = await tx.communityActivity.findFirst({
        where: {
          hostId: userId,
          guestId: input.guestId,
          topic: input.topic,
          startsAt,
          groupId: input.groupId ?? null,
          minutes: input.minutes,
          canceledAt: null,
        },
        select: { id: true },
      });
      if (prior) return prior;
      await throttle(tx, userId, 'activity', 12);
      const row = await tx.communityActivity.create({
        data: { ...input, hostId: userId, startsAt },
        select: { id: true },
      });
      await notify(tx, input.guestId, userId, 'study_invite', row.id, `study:${row.id}`);
      return row;
    });
  }),
);

challenges.put(
  '/activities/:id',
  route(async (req, _res, userId) => {
    const activityId = id(req);
    const { action } = z
      .object({ action: z.enum(['accept', 'decline', 'cancel', 'complete']) })
      .strict()
      .parse(req.body);
    return mutate(userId, async (tx) => {
      const row = await tx.communityActivity.findFirst({
        where: { id: activityId, ...participants(userId) },
      });
      requireCondition(row);
      const host = row.hostId === userId;
      await partner(tx, userId, host ? row.guestId : row.hostId, row.groupId);
      if (action === 'cancel') {
        requireCondition(host);
        if (!row.canceledAt)
          await tx.communityActivity.update({
            where: { id: row.id },
            data: { canceledAt: new Date() },
          });
      } else if (action === 'complete') {
        requireCondition(
          !row.canceledAt && row.accepted && Date.now() >= row.startsAt.getTime(),
          409,
          'This session is not ready to mark complete.',
        );
        if (!(host ? row.hostDoneAt : row.guestDoneAt))
          await tx.communityActivity.update({
            where: { id: row.id },
            data: host ? { hostDoneAt: new Date() } : { guestDoneAt: new Date() },
          });
      } else {
        requireCondition(!host && !row.canceledAt && row.startsAt > new Date());
        await tx.communityActivity.update({
          where: { id: row.id },
          data: { accepted: action === 'accept' },
        });
      }
      await tx.communityNotification.deleteMany({ where: { key: `study:${row.id}` } });
      return null;
    });
  }),
);
