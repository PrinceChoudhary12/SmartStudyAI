export type BrainGymDifficulty = 'easy' | 'medium' | 'hard';
export type BrainGymGameType =
  'memory_match' | 'number_puzzle' | 'reaction_test' | 'attention_scan';

export type MemoryCard = {
  id: string;
  pair: number;
  face: string;
};

export type MemoryGameState = {
  cards: MemoryCard[];
  flippedIds: string[];
  matchedPairs: number[];
  moveTrace: Array<[number, number]>;
  moves: number;
  locked: boolean;
  complete: boolean;
};

const pairCounts: Record<BrainGymDifficulty, number> = {
  easy: 6,
  medium: 8,
  hard: 10,
};

const memoryFaces = ['✦', '●', '▲', '◆', '■', '⬟', '☀', '☾', '♫', '⚑'];

function shuffle<T>(items: T[], random: () => number): T[] {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const sample = Math.min(Math.max(random(), 0), 0.999999999);
    const swapIndex = Math.floor(sample * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
}

export function createMemoryGame(
  difficulty: BrainGymDifficulty,
  random: () => number = Math.random,
): MemoryGameState {
  const pairs = pairCounts[difficulty];
  const cards = shuffle(
    Array.from({ length: pairs }, (_, pair) =>
      [0, 1].map((copy) => ({
        id: `${pair}-${copy}`,
        pair,
        face: memoryFaces[pair],
      })),
    ).flat(),
    random,
  );

  return {
    cards,
    flippedIds: [],
    matchedPairs: [],
    moveTrace: [],
    moves: 0,
    locked: false,
    complete: false,
  };
}

export function flipMemoryCard(state: MemoryGameState, cardId: string): MemoryGameState {
  const card = state.cards.find((item) => item.id === cardId);

  if (
    !card ||
    state.complete ||
    state.locked ||
    state.flippedIds.includes(cardId) ||
    state.matchedPairs.includes(card.pair) ||
    state.flippedIds.length >= 2
  ) {
    return state;
  }

  if (state.flippedIds.length === 0) {
    return { ...state, flippedIds: [cardId] };
  }

  const firstCard = state.cards.find((item) => item.id === state.flippedIds[0]);
  const firstIndex = state.cards.findIndex((item) => item.id === state.flippedIds[0]);
  const moves = state.moves + 1;

  if (firstCard?.pair === card.pair) {
    const matchedPairs = [...state.matchedPairs, card.pair];
    return {
      ...state,
      flippedIds: [],
      matchedPairs,
      moveTrace: [...state.moveTrace, [firstIndex, state.cards.indexOf(card)]],
      moves,
      complete: matchedPairs.length === pairCountsForCards(state.cards),
    };
  }

  return {
    ...state,
    flippedIds: [...state.flippedIds, cardId],
    moveTrace: [...state.moveTrace, [firstIndex, state.cards.indexOf(card)]],
    moves,
    locked: true,
  };
}

export function clearMemoryMismatch(state: MemoryGameState): MemoryGameState {
  if (!state.locked) {
    return state;
  }

  return { ...state, flippedIds: [], locked: false };
}

function pairCountsForCards(cards: MemoryCard[]) {
  return new Set(cards.map((card) => card.pair)).size;
}

export function createSeededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(random: () => number, minimum: number, maximum: number) {
  return minimum + Math.floor(random() * (maximum - minimum + 1));
}

export type NumberPuzzle = {
  sequence: number[];
  options: number[];
  answer: number;
};

export type ReactionPhase = 'ready' | 'waiting' | 'go' | 'false-start' | 'invalid' | 'complete';

export type ReactionGameState = {
  phase: ReactionPhase;
  reactionTimesMs: number[];
  falseStarts: number;
};

export function createReactionGame(): ReactionGameState {
  return { phase: 'ready', reactionTimesMs: [], falseStarts: 0 };
}

export function beginReactionRound(state: ReactionGameState): ReactionGameState {
  if (state.phase !== 'ready' && state.phase !== 'false-start' && state.phase !== 'invalid')
    return state;
  return { ...state, phase: 'waiting' };
}

export function showReactionSignal(state: ReactionGameState): ReactionGameState {
  return state.phase === 'waiting' ? { ...state, phase: 'go' } : state;
}

export function recordReactionClick(
  state: ReactionGameState,
  timestamp: number,
  signalAt: number,
): ReactionGameState {
  if (state.phase === 'waiting')
    return { ...state, phase: 'false-start', falseStarts: state.falseStarts + 1 };
  if (state.phase !== 'go') return state;

  const reactionTime = Math.round(timestamp - signalAt);
  if (reactionTime < 100 || reactionTime > 2000) {
    return { ...state, phase: 'invalid', falseStarts: state.falseStarts + 1 };
  }

  const reactionTimesMs = [...state.reactionTimesMs, reactionTime];
  return { ...state, phase: reactionTimesMs.length === 5 ? 'complete' : 'ready', reactionTimesMs };
}

const puzzleConfig: Record<
  BrainGymDifficulty,
  { sequenceLength: number; minStep: number; maxStep: number }
> = {
  easy: { sequenceLength: 4, minStep: 1, maxStep: 5 },
  medium: { sequenceLength: 5, minStep: 6, maxStep: 15 },
  hard: { sequenceLength: 6, minStep: 16, maxStep: 40 },
};

export function createNumberPuzzles(
  seed: number,
  difficulty: BrainGymDifficulty,
  count = 5,
): NumberPuzzle[] {
  const random = createSeededRandom(seed);
  const config = puzzleConfig[difficulty];

  return Array.from({ length: count }, () => {
    const start = randomInt(random, 1, 30);
    const step = randomInt(random, config.minStep, config.maxStep);
    const sequence = Array.from(
      { length: config.sequenceLength },
      (_, index) => start + index * step,
    );
    const answer = start + config.sequenceLength * step;
    const options = shuffle([answer, answer + step, answer - step, answer + step * 2], random);

    return { sequence, options, answer };
  });
}

export function scoreMemoryResult(
  difficulty: BrainGymDifficulty,
  moves: number,
  durationMs: number,
) {
  const pairs = pairCounts[difficulty];
  return {
    score: Math.max(0, Math.round(1000 - (moves - pairs) * 25 - durationMs / 10000)),
    accuracy: Math.round((pairs / moves) * 100),
  };
}

export function scorePuzzleResult(wrongAttempts: number) {
  return {
    score: Math.max(0, 500 - wrongAttempts * 25),
    accuracy: Math.round((5 / (5 + wrongAttempts)) * 100),
  };
}

export function scoreReactionResult(reactionTimesMs: number[], falseStarts: number) {
  const averageMs = Math.round(
    reactionTimesMs.reduce((sum, time) => sum + time, 0) / reactionTimesMs.length,
  );
  return {
    score: Math.max(0, 1000 - averageMs - falseStarts * 25),
    accuracy: Math.round((reactionTimesMs.length / (reactionTimesMs.length + falseStarts)) * 100),
    averageMs,
  };
}

export const attentionRoundCount = 8;
const attentionCodes = ['RX8', 'XR8', 'R8X', 'X8R', '8RX', '8XR', 'RR8', 'XX8'];

export function createAttentionRounds(seed: number, difficulty: BrainGymDifficulty) {
  const random = createSeededRandom(seed);
  const optionCount = { easy: 4, medium: 6, hard: 8 }[difficulty];

  return Array.from({ length: attentionRoundCount }, () => {
    const options = shuffle(attentionCodes, random).slice(0, optionCount);
    const answer = randomInt(random, 0, options.length - 1);
    return { target: options[answer], options, answer };
  });
}

export function scoreAttentionResult(correct: number) {
  return { score: correct * 100, accuracy: Math.round((correct / attentionRoundCount) * 100) };
}
