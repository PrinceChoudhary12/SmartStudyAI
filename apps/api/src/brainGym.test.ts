import { createAttentionRounds, scoreAttentionResult } from '@smartstudy-ai/shared';
import { describe, expect, it } from 'vitest';
import {
  beginReactionRound,
  clearMemoryMismatch,
  createReactionGame,
  createMemoryGame,
  createNumberPuzzles,
  flipMemoryCard,
  recordReactionClick,
  scoreMemoryResult,
  scorePuzzleResult,
  scoreReactionResult,
  showReactionSignal,
} from '@smartstudy-ai/shared';

describe('Brain Gym game rules', () => {
  it('creates shuffled memory cards for each difficulty', () => {
    const easy = createMemoryGame('easy', () => 0.5);
    const hard = createMemoryGame('hard', () => 0.5);

    expect(easy.cards).toHaveLength(12);
    expect(hard.cards).toHaveLength(20);
    expect(easy.cards.map((card) => card.id)).not.toEqual(
      Array.from({ length: 12 }, (_, index) => `${Math.floor(index / 2)}-${index % 2}`),
    );
  });

  it('matches pairs, counts moves, locks mismatches, and blocks invalid flips', () => {
    let game = createMemoryGame('easy', () => 0.5);
    const pairZero = game.cards.filter((card) => card.pair === 0);

    game = flipMemoryCard(game, pairZero[0].id);
    game = flipMemoryCard(game, pairZero[1].id);
    expect(game.matchedPairs).toEqual([0]);
    expect(game.moves).toBe(1);

    const unmatched = game.cards.find((card) => card.pair !== 0)!;
    const different = game.cards.find((card) => card.pair !== 0 && card.pair !== unmatched.pair)!;
    game = flipMemoryCard(game, unmatched.id);
    game = flipMemoryCard(game, different.id);

    expect(game.locked).toBe(true);
    expect(flipMemoryCard(game, pairZero[0].id)).toBe(game);
    expect(clearMemoryMismatch(game)).toMatchObject({ locked: false, flippedIds: [] });
  });

  it('completes a memory board and resets to an untouched new game', () => {
    let game = createMemoryGame('easy', () => 0.5);
    const pairs = new Map<number, string[]>();
    for (const card of game.cards) pairs.set(card.pair, [...(pairs.get(card.pair) ?? []), card.id]);
    for (const cardIds of pairs.values()) {
      game = flipMemoryCard(game, cardIds[0]);
      game = flipMemoryCard(game, cardIds[1]);
    }

    expect(game.complete).toBe(true);
    expect(game.matchedPairs).toHaveLength(6);
    expect(game.moves).toBe(6);
    expect(flipMemoryCard(game, game.cards[0].id)).toBe(game);

    const restarted = createMemoryGame('easy', () => 0.5);
    expect(restarted).toMatchObject({
      moves: 0,
      matchedPairs: [],
      flippedIds: [],
      complete: false,
    });
  });

  it('generates deterministic number puzzles with a unique arithmetic answer', () => {
    const first = createNumberPuzzles(7231, 'medium');
    const second = createNumberPuzzles(7231, 'medium');

    expect(first).toEqual(second);
    expect(first).toHaveLength(5);
    for (const puzzle of first) {
      const step = puzzle.sequence[1] - puzzle.sequence[0];
      expect(
        puzzle.sequence.slice(1).every((value, index) => value - puzzle.sequence[index] === step),
      ).toBe(true);
      expect(puzzle.answer).toBe(puzzle.sequence.at(-1)! + step);
      expect(new Set(puzzle.options)).toHaveProperty('size', 4);
      expect(puzzle.options.filter((option) => option === puzzle.answer)).toHaveLength(1);
    }
  });

  it('scores completed games deterministically and penalizes misses/false starts', () => {
    expect(scoreMemoryResult('easy', 8, 60000)).toEqual({ score: 944, accuracy: 75 });
    expect(scorePuzzleResult(2)).toEqual({ score: 450, accuracy: 71 });
    expect(scoreReactionResult([250, 270, 230, 260, 240], 1)).toEqual({
      score: 725,
      accuracy: 83,
      averageMs: 250,
    });
  });

  it('rejects reaction false starts, out-of-window times, and duplicate clicks', () => {
    let game = beginReactionRound(createReactionGame());
    game = recordReactionClick(game, 900, 0);
    expect(game).toMatchObject({ phase: 'false-start', falseStarts: 1, reactionTimesMs: [] });

    game = beginReactionRound(game);
    game = showReactionSignal(game);
    game = recordReactionClick(game, 50, 0);
    expect(game).toMatchObject({ phase: 'invalid', falseStarts: 2, reactionTimesMs: [] });
    expect(recordReactionClick(game, 160, 0)).toBe(game);
  });

  it('accepts five valid reaction attempts and blocks repeated completion clicks', () => {
    let game = createReactionGame();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      game = showReactionSignal(beginReactionRound(game));
      game = recordReactionClick(game, 250, 0);
    }

    expect(game).toMatchObject({ phase: 'complete', reactionTimesMs: [250, 250, 250, 250, 250] });
    expect(recordReactionClick(game, 300, 0)).toBe(game);
  });
});

describe('Attention Scan', () => {
  it.each([
    ['easy', 4],
    ['medium', 6],
    ['hard', 8],
  ] as const)('generates unique, repeatable choices on %s', (difficulty, count) => {
    const rounds = createAttentionRounds(431, difficulty);
    expect(rounds).toEqual(createAttentionRounds(431, difficulty));
    expect(rounds).toHaveLength(8);
    for (const { options, target, answer } of rounds) {
      expect(new Set(options).size).toBe(count);
      expect(options[answer]).toBe(target);
    }
  });
  it('scores accuracy consistently', () => {
    expect(scoreAttentionResult(0)).toEqual({ score: 0, accuracy: 0 });
    expect(scoreAttentionResult(7)).toEqual({ score: 700, accuracy: 88 });
    expect(scoreAttentionResult(8)).toEqual({ score: 800, accuracy: 100 });
  });
});
