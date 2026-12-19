import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { comparePassword } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { event } from '../lib/telemetry.js';
import { clearAuthCookie, requireAuth } from '../middleware/auth.js';
import { requireCondition } from '../lib/community/policy.js';
import { route } from './community/http.js';

export const privacyRouter = Router();
const exportTransactionTimeoutMs = 15_000;
const password = z.string().min(8).max(128);
privacyRouter.use(
  '/privacy',
  requireAuth,
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 6,
    keyGenerator: (req) => req.user!.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Too many privacy requests. Try again later.' },
  }),
);

async function confirmPassword(userId: string, candidate: string) {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  requireCondition(
    row && (await comparePassword(candidate, row.passwordHash)),
    403,
    'Password confirmation failed.',
  );
  return row.passwordHash;
}

privacyRouter.post(
  '/privacy/export',
  route(async (req, res, userId) => {
    await confirmPassword(userId, z.object({ password }).strict().parse(req.body).password);
    const [account, data] = await prisma
      .$transaction(
        async (tx) => {
          const account = await tx.user.findUnique({
            where: { id: userId },
            select: {
              name: true,
              email: true,
              createdAt: true,
              educationProfile: true,
              aiAdultSelfAttestedAt: true,
            },
          });
          requireCondition(account);
          const entries = await Promise.all([
            tx.subject.findMany({ where: { userId }, take: 501 }),
            tx.chapter.findMany({ where: { subject: { userId } }, take: 501 }),
            tx.note.findMany({ where: { userId }, take: 501 }),
            tx.studySession.findMany({ where: { userId }, take: 501 }),
            tx.moodEntry.findMany({ where: { userId }, take: 501 }),
            tx.quiz.findMany({ where: { ownerId: userId }, take: 501 }),
            tx.quizQuestion.findMany({ where: { quiz: { ownerId: userId } }, take: 501 }),
            tx.quizAttempt.findMany({ where: { userId }, take: 501 }),
            tx.flashcardDeck.findMany({ where: { ownerId: userId }, take: 501 }),
            tx.flashcard.findMany({ where: { deck: { ownerId: userId } }, take: 501 }),
            tx.flashcardProgress.findMany({ where: { userId }, take: 501 }),
            tx.plannerTask.findMany({ where: { userId }, take: 501 }),
            tx.brainGymResult.findMany({ where: { userId }, take: 501 }),
            tx.progressEvent.findMany({ where: { userId }, take: 501 }),
            tx.progressGoal.findMany({ where: { userId }, take: 501 }),
            tx.goalCompletion.findMany({ where: { userId }, take: 501 }),
            tx.achievementUnlock.findMany({ where: { userId }, take: 501 }),
            tx.aiConversation.findMany({ where: { userId }, take: 501 }),
            tx.aiMessage.findMany({
              where: { conversation: { userId } },
              take: 501,
              select: { id: true, conversationId: true, role: true, text: true, createdAt: true },
            }),
            tx.academicEvent.findMany({ where: { userId }, take: 501 }),
            tx.academicReminder.findMany({
              where: { userId },
              take: 501,
              select: {
                eventId: true,
                kind: true,
                rule: true,
                scheduledAt: true,
                state: true,
                deliveredAt: true,
                readAt: true,
                dismissedAt: true,
              },
            }),
            tx.notificationPreferences.findMany({ where: { userId }, take: 501 }),
            tx.pushDevice.findMany({
              where: { userId },
              take: 501,
              select: { label: true, createdAt: true },
            }),
            tx.aiDraft.findMany({ where: { userId }, take: 501 }),
            tx.aiRequest.findMany({
              where: { userId },
              take: 501,
              select: {
                model: true,
                state: true,
                inputTokens: true,
                outputTokens: true,
                createdAt: true,
              },
            }),
          ]);
          requireCondition(
            entries.every((rows) => rows.length <= 500),
            409,
            'This account exceeds the self-service export limit. Request an assisted export from the operator.',
          );
          const categories = [
            'subjects',
            'chapters',
            'notes',
            'studySessions',
            'moodEntries',
            'quizzes',
            'quizQuestions',
            'quizAttempts',
            'flashcardDecks',
            'flashcards',
            'flashcardProgress',
            'plannerTasks',
            'brainGymResults',
            'progressEvents',
            'progressGoals',
            'goalCompletions',
            'achievements',
            'aiConversations',
            'aiMessages',
            'academicEvents',
            'academicReminders',
            'notificationPreferences',
            'notificationDevices',
            'aiDrafts',
            'aiUsage',
          ];
          return [
            account,
            Object.fromEntries(categories.map((category, index) => [category, entries[index]])),
          ];
        },
        // The reads share one snapshot and one connection. Remote database latency
        // accumulates across the reads, even when they are issued with Promise.all.
        { isolationLevel: 'RepeatableRead', timeout: exportTransactionTimeoutMs },
      )
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          event('warn', 'private_export_database_error', {
            requestId: String(res.getHeader('X-Request-Id') ?? ''),
            code: error.code,
          });
          if (error.code === 'P2028') {
            requireCondition(false, 503, 'Private data export could not finish. Please try again.');
          }
        }
        throw error;
      });
    const payload = { exportedAt: new Date(), scope: 'private-study-account', account, ...data };
    requireCondition(
      Buffer.byteLength(JSON.stringify(payload)) <= 8 * 1024 * 1024,
      409,
      'This account exceeds the self-service export size. Request an assisted export from the operator.',
    );
    res.set('Content-Disposition', 'attachment; filename="smartstudy-private-data.json"');
    return payload;
  }),
);

privacyRouter.post(
  '/privacy/delete',
  route(async (req, res, userId) => {
    const input = z
      .object({ password, confirmation: z.literal('DELETE MY ACCOUNT') })
      .strict()
      .parse(req.body);
    const hash = await confirmPassword(userId, input.password);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(8042509)`;
      const account = await tx.user.findUnique({
        where: { id: userId },
        select: {
          passwordHash: true,
          operatorAccount: true,
          communityProfile: { select: { userId: true } },
          communityEligibility: { select: { userId: true } },
        },
      });
      requireCondition(account?.passwordHash === hash, 403, 'Password confirmation expired.');
      const evidence = await tx.communityReport.findFirst({
        where: { OR: [{ reporterId: userId }, { subjectId: userId }] },
        select: { id: true },
      });
      const audit = await tx.operatorAudit.findFirst({
        where: { OR: [{ actorId: userId }, { targetId: userId }] },
        select: { id: true },
      });
      requireCondition(
        !account.operatorAccount &&
          !account.communityProfile &&
          !account.communityEligibility &&
          !evidence &&
          !audit,
        409,
        'This account requires operator-assisted deletion to protect shared content or retained evidence.',
      );
      await tx.user.delete({ where: { id: userId } });
    });
    clearAuthCookie(res);
    event('info', 'private_account_deleted');
    return null;
  }),
);
