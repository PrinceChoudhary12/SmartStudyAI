import { prisma } from '../prisma.js';
import { aiConfig, type Generation, type Provider } from './provider.js';

export class AiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function reserveRequest(userId: string, requestKey: string, provider: Provider) {
  return prisma.$transaction(async (tx) => {
    // A transaction-scoped lock serializes reservations across API processes.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(8042508)`;
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const [spent, attempts, pending, existing, globalSpent] = await Promise.all([
      tx.aiRequest.count({
        where: {
          userId,
          createdAt: { gte: today },
          OR: [{ state: 'complete' }, { state: 'pending', leaseUntil: { gt: now } }],
        },
      }),
      tx.aiRequest.count({ where: { userId, createdAt: { gte: today } } }),
      tx.aiRequest.findMany({
        where: { state: 'pending', leaseUntil: { gt: now } },
        take: 2,
        select: { userId: true },
      }),
      tx.aiRequest.findUnique({
        where: { userId_requestKey: { userId, requestKey } },
        select: { id: true },
      }),
      tx.aiRequest.count({ where: { createdAt: { gte: today } } }),
    ]);
    if (existing)
      throw new AiRequestError(
        409,
        'This request was already submitted. Reload the conversation or draft list.',
      );
    if (spent >= aiConfig.AI_DAILY_LIMIT)
      throw new AiRequestError(429, 'Daily AI allowance reached. It resets at midnight UTC.');
    if (attempts >= aiConfig.AI_DAILY_LIMIT * 2)
      throw new AiRequestError(429, 'Daily AI attempt limit reached. It resets at midnight UTC.');
    if (globalSpent >= aiConfig.AI_GLOBAL_DAILY_LIMIT)
      throw new AiRequestError(
        429,
        'The daily assistant capacity has been reached. Try again after midnight UTC.',
      );
    if (pending.length >= 2 || pending.some((row) => row.userId === userId))
      throw new AiRequestError(
        429,
        'The assistant is busy. Try again after the current request ends.',
      );
    if (aiConfig.AI_GROQ_EVALUATION === 'yes' || aiConfig.AI_GROQ_OWNER_PILOT === 'yes') {
      const recent = await tx.aiRequest.findFirst({
        where: { createdAt: { gt: new Date(now.getTime() - 60_000) } },
        select: { id: true },
      });
      if (recent || globalSpent >= 20) {
        throw new AiRequestError(
          429,
          'Groq Free quota reached. Allow one minute between requests and at most 20 daily.',
        );
      }
    }
    return tx.aiRequest.create({
      data: {
        userId,
        requestKey,
        model: provider.model,
        leaseUntil: new Date(now.getTime() + aiConfig.AI_TIMEOUT_MS + 15_000),
      },
      select: { id: true },
    });
  });
}

export const completedUsage = (output: Generation) => ({
  state: 'complete',
  inputTokens: output.inputTokens,
  outputTokens: output.outputTokens,
});

export async function failRequest(id: string, status: 'failed' | 'canceled', output?: Generation) {
  await prisma.aiRequest.updateMany({
    where: { id, state: 'pending' },
    data: {
      state: status,
      inputTokens: output?.inputTokens,
      outputTokens: output?.outputTokens,
    },
  });
}
