import { Router } from 'express';
import { z } from 'zod';
import {
  attentionRoundCount,
  createAttentionRounds,
  scoreAttentionResult,
  createMemoryGame,
  createNumberPuzzles,
  createSeededRandom,
  scoreMemoryResult,
  scorePuzzleResult,
  scoreReactionResult,
  type BrainGymDifficulty,
  type BrainGymGameType,
} from '@smartstudy-ai/shared';
import { prisma } from '../lib/prisma.js';
import { lockProgress, progressTransactionOptions, recordProgress } from '../lib/progress.js';
import { requireAuth, requireOnboarded } from '../middleware/auth.js';

const brainGymRouter = Router();
brainGymRouter.use('/brain-gym', requireAuth, requireOnboarded);

const gameTypes = ['memory_match', 'number_puzzle', 'reaction_test', 'attention_scan'] as const;

const difficultySchema = z.enum(['easy', 'medium', 'hard']);
const durationSchema = z
  .number()
  .int()
  .min(1)
  .max(30 * 60 * 1000);
const baseResultSchema = z.object({
  difficulty: difficultySchema,
  durationMs: durationSchema,
});

const memoryResultSchema = baseResultSchema
  .extend({
    gameType: z.literal('memory_match'),
    seed: z.number().int().min(0).max(0xffffffff),
    moves: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0)])).max(500),
  })
  .strict();

const puzzleResultSchema = baseResultSchema
  .extend({
    gameType: z.literal('number_puzzle'),
    seed: z.number().int().min(0).max(0xffffffff),
    responses: z
      .array(
        z.object({
          puzzleIndex: z.number().int().min(0).max(4),
          answer: z.number().int(),
        }),
      )
      .min(5)
      .max(100),
  })
  .strict();

const reactionResultSchema = baseResultSchema
  .extend({
    gameType: z.literal('reaction_test'),
    reactionTimesMs: z.array(z.number().int().min(100).max(2000)).length(5),
    falseStarts: z.number().int().min(0).max(5),
  })
  .strict();

const attentionResultSchema = baseResultSchema
  .extend({
    gameType: z.literal('attention_scan'),
    seed: z.number().int().min(0).max(0xffffffff),
    selections: z.array(z.number().int().min(0).max(7)).length(attentionRoundCount),
  })
  .strict();

const submissionSchema = z.discriminatedUnion('gameType', [
  memoryResultSchema,
  puzzleResultSchema,
  reactionResultSchema,
  attentionResultSchema,
]);

const pairCount: Record<BrainGymDifficulty, number> = { easy: 6, medium: 8, hard: 10 };

type CalculatedResult = {
  gameType: BrainGymGameType;
  difficulty: BrainGymDifficulty;
  score: number;
  accuracy: number;
  durationMs: number;
  moves?: number;
  attempts?: number;
  falseStarts: number;
  reactionAverageMs?: number;
};

function calculateSubmission(body: z.infer<typeof submissionSchema>): CalculatedResult | null {
  if (body.gameType === 'memory_match') {
    const expectedPairs = pairCount[body.difficulty];
    const cardPairs = createMemoryGame(body.difficulty, createSeededRandom(body.seed)).cards.map(
      (card) => card.pair,
    );
    if (body.moves.length < expectedPairs) {
      return null;
    }

    const matched = new Set<number>();
    for (const [firstIndex, secondIndex] of body.moves) {
      if (
        firstIndex === secondIndex ||
        firstIndex >= cardPairs.length ||
        secondIndex >= cardPairs.length
      ) {
        return null;
      }
      const firstPair = cardPairs[firstIndex];
      const secondPair = cardPairs[secondIndex];
      if (matched.has(firstPair) || matched.has(secondPair)) {
        return null;
      }
      if (firstPair === secondPair) {
        matched.add(firstPair);
      }
    }

    if (matched.size !== expectedPairs) {
      return null;
    }

    const scored = scoreMemoryResult(body.difficulty, body.moves.length, body.durationMs);
    return {
      gameType: body.gameType,
      difficulty: body.difficulty,
      score: scored.score,
      accuracy: scored.accuracy,
      durationMs: body.durationMs,
      moves: body.moves.length,
      falseStarts: 0,
    };
  }

  if (body.gameType === 'number_puzzle') {
    const puzzles = createNumberPuzzles(body.seed, body.difficulty, 5);
    let puzzleIndex = 0;
    let wrongAttempts = 0;
    const misses = new Set<number>();

    for (const response of body.responses) {
      const puzzle = puzzles[puzzleIndex];
      if (
        !puzzle ||
        response.puzzleIndex !== puzzleIndex ||
        !puzzle.options.includes(response.answer) ||
        misses.has(response.answer)
      ) {
        return null;
      }
      if (response.answer === puzzle.answer) {
        puzzleIndex += 1;
        misses.clear();
      } else {
        misses.add(response.answer);
        wrongAttempts += 1;
      }
    }

    if (puzzleIndex !== puzzles.length) {
      return null;
    }

    const scored = scorePuzzleResult(wrongAttempts);
    return {
      gameType: body.gameType,
      difficulty: body.difficulty,
      score: scored.score,
      accuracy: scored.accuracy,
      durationMs: body.durationMs,
      attempts: body.responses.length,
      falseStarts: 0,
    };
  }

  if (body.gameType === 'attention_scan') {
    const rounds = createAttentionRounds(body.seed, body.difficulty);
    if (body.selections.some((selection, index) => selection >= rounds[index].options.length)) {
      return null;
    }

    const correct = body.selections.filter(
      (selection, index) => selection === rounds[index].answer,
    ).length;
    return {
      gameType: body.gameType,
      difficulty: body.difficulty,
      ...scoreAttentionResult(correct),
      durationMs: body.durationMs,
      attempts: attentionRoundCount,
      falseStarts: 0,
    };
  }

  if (body.durationMs < body.reactionTimesMs.reduce((sum, time) => sum + time, 0)) {
    return null;
  }

  const scored = scoreReactionResult(body.reactionTimesMs, body.falseStarts);
  return {
    gameType: body.gameType,
    difficulty: body.difficulty,
    score: scored.score,
    accuracy: scored.accuracy,
    durationMs: body.durationMs,
    attempts: body.reactionTimesMs.length,
    reactionAverageMs: Math.round(
      body.reactionTimesMs.reduce((sum, time) => sum + time, 0) / body.reactionTimesMs.length,
    ),
    falseStarts: body.falseStarts,
  };
}

function publicResult(result: {
  id: string;
  gameType: BrainGymGameType;
  difficulty: 'easy' | 'medium' | 'hard';
  score: number;
  accuracy: number;
  durationMs: number;
  moves: number | null;
  attempts: number | null;
  falseStarts: number;
  createdAt: Date;
}) {
  return {
    id: result.id,
    gameType: result.gameType,
    difficulty: result.difficulty,
    score: result.score,
    accuracy: result.accuracy,
    durationMs: result.durationMs,
    moves: result.moves,
    attempts: result.attempts,
    falseStarts: result.falseStarts,
    createdAt: result.createdAt.toISOString(),
  };
}

brainGymRouter.get('/brain-gym/results', async (req, res) => {
  const querySchema = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Invalid result history query.' });
  }

  const userId = req.user!.id;
  const [results, ...bests] = await Promise.all([
    prisma.brainGymResult.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: parsed.data.limit,
    }),
    ...gameTypes.map((gameType) =>
      prisma.brainGymResult.findFirst({
        where: { userId, gameType },
        orderBy: [{ score: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
    ),
  ]);

  return res.status(200).json({
    success: true,
    data: results.map(publicResult),
    personalBests: bests.filter((best) => best !== null).map(publicResult),
  });
});

brainGymRouter.post('/brain-gym/results', async (req, res) => {
  const parsed = submissionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid completed game result.',
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  const calculated = calculateSubmission(parsed.data);
  if (!calculated) {
    return res
      .status(400)
      .json({ success: false, message: 'The submitted game trace is invalid or incomplete.' });
  }

  const userId = req.user!.id;
  const result = await prisma.$transaction(async (tx) => {
    await lockProgress(tx, userId);
    const now = new Date();
    const saved = await tx.brainGymResult.create({
      data: { ...calculated, userId, createdAt: now },
    });
    await recordProgress(tx, {
      userId,
      kind: 'game',
      sourceId: saved.id,
      repeatKey: saved.gameType,
      now,
    });
    return saved;
  }, progressTransactionOptions);

  return res.status(201).json({
    success: true,
    message: 'Brain Gym result saved.',
    data: publicResult(result),
  });
});

brainGymRouter.get('/brain-gym/results/:id', async (req, res) => {
  const result = await prisma.brainGymResult.findFirst({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (!result) {
    return res.status(404).json({ success: false, message: 'Brain Gym result not found.' });
  }
  return res.status(200).json({ success: true, data: publicResult(result) });
});

export { brainGymRouter, calculateSubmission };
