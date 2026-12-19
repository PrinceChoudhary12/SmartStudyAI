export type ApiResponse<T> = {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
};

export type HealthCheckResponse = {
  appName: string;
  status: 'ok';
  environment: string;
  timestamp: string;
};

export {
  attentionRoundCount,
  createAttentionRounds,
  scoreAttentionResult,
  beginReactionRound,
  clearMemoryMismatch,
  createReactionGame,
  createSeededRandom,
  createMemoryGame,
  createNumberPuzzles,
  flipMemoryCard,
  scoreMemoryResult,
  scorePuzzleResult,
  scoreReactionResult,
  recordReactionClick,
  showReactionSignal,
} from './brainGym.js';
export type {
  BrainGymDifficulty,
  BrainGymGameType,
  MemoryCard,
  MemoryGameState,
  NumberPuzzle,
  ReactionGameState,
  ReactionPhase,
} from './brainGym.js';

export const APP_NAME = 'SmartStudy AI';
export const DEFAULT_ENVIRONMENT = 'development';

export * from './academic.js';
