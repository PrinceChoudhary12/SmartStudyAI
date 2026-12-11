import { useEffect, useRef, useState } from 'react';
import {
  beginReactionRound,
  createAttentionRounds,
  scoreAttentionResult,
  clearMemoryMismatch,
  createReactionGame,
  createMemoryGame,
  createNumberPuzzles,
  createSeededRandom,
  flipMemoryCard,
  recordReactionClick,
  scorePuzzleResult,
  scoreReactionResult,
  showReactionSignal,
  type BrainGymDifficulty,
  type BrainGymGameType,
  type MemoryGameState,
  type NumberPuzzle,
  type ReactionGameState,
} from '@smartstudy-ai/shared';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';
type ActiveGame = BrainGymGameType | null;
type BrainGymSubmission = {
  gameType: BrainGymGameType;
  difficulty: BrainGymDifficulty;
  durationMs: number;
  seed?: number;
  moves?: Array<[number, number]>;
  responses?: Array<{ puzzleIndex: number; answer: number }>;
  reactionTimesMs?: number[];
  falseStarts?: number;
  selections?: number[];
};
type BrainGymResult = {
  id: string;
  gameType: BrainGymGameType;
  difficulty: BrainGymDifficulty;
  score: number;
  accuracy: number;
  durationMs: number;
  moves: number | null;
  attempts: number | null;
  falseStarts: number;
  createdAt: string;
};

const games: Array<{
  id: BrainGymGameType;
  title: string;
  category: string;
  description: string;
  instructions: string;
  symbol: string;
}> = [
  {
    id: 'memory_match',
    title: 'Memory Match',
    category: 'Recall',
    description: 'Find matching symbols with as few turns as possible.',
    instructions: 'Flip two cards at a time. A turn counts after the second card.',
    symbol: '◈',
  },
  {
    id: 'number_puzzle',
    title: 'Number Sequence',
    category: 'Logic',
    description: 'Spot a constant step and choose the next number.',
    instructions: 'Solve five sequences. Wrong answers add attempts.',
    symbol: '∑',
  },
  {
    id: 'reaction_test',
    title: 'Reaction Test',
    category: 'Attention',
    description: 'Wait for the signal, then react as quickly as you can.',
    instructions: 'Complete five valid signals. Early clicks count as false starts.',
    symbol: '◉',
  },
  {
    id: 'attention_scan',
    title: 'Attention Scan',
    category: 'Selective attention',
    description: 'Find the exact code among similar choices.',
    instructions: 'Choose one code per round. Complete eight rounds.',
    symbol: '⌕',
  },
];
const difficulties: BrainGymDifficulty[] = ['easy', 'medium', 'hard'];
const difficultyLabels: Record<BrainGymDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};
const gameLabels: Record<BrainGymGameType, string> = {
  memory_match: 'Memory Match',
  number_puzzle: 'Number Sequence',
  reaction_test: 'Reaction Test',
  attention_scan: 'Attention Scan',
};

function newSeed() {
  return globalThis.crypto?.getRandomValues
    ? globalThis.crypto.getRandomValues(new Uint32Array(1))[0]
    : Math.floor(Math.random() * 0xffffffff);
}

function formatDuration(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function DifficultyControl({
  value,
  onChange,
  disabled = false,
}: {
  value: BrainGymDifficulty;
  onChange: (value: BrainGymDifficulty) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="gym-difficulty" disabled={disabled}>
      <legend>Difficulty</legend>
      <div className="gym-segmented">
        {difficulties.map((level) => (
          <button
            type="button"
            key={level}
            className={value === level ? 'selected' : ''}
            aria-pressed={value === level}
            onClick={() => onChange(level)}
          >
            {difficultyLabels[level]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ResultNotice({
  status,
  error,
  onRetry,
}: {
  status: 'idle' | 'saving' | 'saved' | 'error';
  error: string;
  onRetry: () => void;
}) {
  if (status === 'saving')
    return (
      <p className="gym-save-status" role="status">
        Saving result…
      </p>
    );
  if (status === 'saved')
    return (
      <p className="gym-save-status" role="status">
        Result saved to your history.
      </p>
    );
  if (status === 'error')
    return (
      <div className="gym-save-error" role="alert">
        <span>{error}</span>
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Retry save
        </button>
      </div>
    );
  return null;
}

function GameActions({ onRestart, onExit }: { onRestart: () => void; onExit: () => void }) {
  return (
    <div className="gym-game-actions">
      <button type="button" className="btn btn-primary" onClick={onRestart}>
        Play again
      </button>
      <button type="button" className="btn btn-secondary" onClick={onExit}>
        Back to Brain Gym
      </button>
    </div>
  );
}

type GameProps = {
  difficulty: BrainGymDifficulty;
  onSubmit: (submission: BrainGymSubmission) => void;
  onExit: () => void;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  saveError: string;
  onRetrySave: () => void;
};

function MemoryMatch(props: GameProps) {
  const { difficulty, onSubmit, onExit, saveStatus, saveError, onRetrySave } = props;
  const [seed, setSeed] = useState(newSeed);
  const [game, setGame] = useState<MemoryGameState>(() =>
    createMemoryGame(difficulty, createSeededRandom(seed)),
  );
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAt = useRef(performance.now());
  const completionSubmitted = useRef(false);
  const mismatchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const restart = () => {
    if (mismatchTimer.current) clearTimeout(mismatchTimer.current);
    const nextSeed = newSeed();
    setSeed(nextSeed);
    setGame(createMemoryGame(difficulty, createSeededRandom(nextSeed)));
    startedAt.current = performance.now();
    completionSubmitted.current = false;
    setElapsedMs(0);
  };

  useEffect(() => {
    if (!game.locked) return;
    mismatchTimer.current = setTimeout(
      () => setGame((current) => clearMemoryMismatch(current)),
      700,
    );
    return () => {
      if (mismatchTimer.current) clearTimeout(mismatchTimer.current);
    };
  }, [game.locked]);
  useEffect(() => {
    if (game.complete && !completionSubmitted.current) {
      completionSubmitted.current = true;
      const durationMs = Math.max(1, Math.round(performance.now() - startedAt.current));
      onSubmit({ gameType: 'memory_match', difficulty, durationMs, seed, moves: game.moveTrace });
      setElapsedMs(durationMs);
      heading.current?.focus();
    }
  }, [difficulty, game.complete, game.moveTrace, onSubmit, seed]);
  useEffect(() => {
    if (game.complete) return;
    const timer = setInterval(() => setElapsedMs(performance.now() - startedAt.current), 250);
    return () => clearInterval(timer);
  }, [game.complete]);

  return (
    <section className="gym-game-view" aria-labelledby="memory-title">
      <div className="gym-game-topline">
        <div>
          <p className="eyebrow accent">Recall / {difficultyLabels[difficulty]}</p>
          <h2 id="memory-title">Memory Match</h2>
        </div>
        <div className="gym-metrics" aria-label="Game progress">
          <span>
            <strong>{game.moves}</strong>
            <small>Moves</small>
          </span>
          <span>
            <strong>
              {game.matchedPairs.length}/{game.cards.length / 2}
            </strong>
            <small>Pairs</small>
          </span>
          <span>
            <strong>{formatDuration(elapsedMs)}</strong>
            <small>Time</small>
          </span>
        </div>
      </div>
      <p className="gym-instruction">Reveal two cards. Match all the symbols to finish.</p>
      <div className={`memory-grid memory-grid-${difficulty}`} aria-label="Memory cards">
        {game.cards.map((card, index) => {
          const revealed =
            game.flippedIds.includes(card.id) || game.matchedPairs.includes(card.pair);
          const matched = game.matchedPairs.includes(card.pair);
          return (
            <button
              type="button"
              key={card.id}
              className={`memory-card ${revealed ? 'revealed' : ''} ${matched ? 'matched' : ''}`}
              aria-label={
                matched
                  ? `Card ${index + 1}, matched ${card.face}`
                  : revealed
                    ? `Card ${index + 1}, ${card.face}`
                    : `Card ${index + 1}, hidden`
              }
              aria-pressed={revealed}
              disabled={matched || game.locked || game.complete}
              onClick={() => setGame((current) => flipMemoryCard(current, card.id))}
            >
              <span aria-hidden="true">{revealed ? card.face : '+'}</span>
            </button>
          );
        })}
      </div>
      {game.complete ? (
        <div className="gym-completion" aria-live="polite">
          <p className="eyebrow accent">All pairs found</p>
          <h3 ref={heading} tabIndex={-1}>
            Nice recall.
          </h3>
          <p>
            {game.moves} turns · {formatDuration(elapsedMs)}
          </p>
          <ResultNotice status={saveStatus} error={saveError} onRetry={onRetrySave} />
          <GameActions onRestart={restart} onExit={onExit} />
        </div>
      ) : (
        <div className="gym-game-actions">
          <button type="button" className="btn btn-secondary" onClick={restart}>
            Restart game
          </button>
          <button type="button" className="btn btn-secondary" onClick={onExit}>
            Exit game
          </button>
        </div>
      )}
    </section>
  );
}

function NumberPuzzle(props: GameProps) {
  const { difficulty, onSubmit, onExit, saveStatus, saveError, onRetrySave } = props;
  const [seed, setSeed] = useState(newSeed);
  const [puzzles, setPuzzles] = useState<NumberPuzzle[]>(() =>
    createNumberPuzzles(seed, difficulty),
  );
  const [index, setIndex] = useState(0);
  const [responses, setResponses] = useState<Array<{ puzzleIndex: number; answer: number }>>([]);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [message, setMessage] = useState('');
  const [startedAt, setStartedAt] = useState(performance.now());
  const [durationMs, setDurationMs] = useState(0);
  const [complete, setComplete] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const restart = () => {
    const nextSeed = newSeed();
    setSeed(nextSeed);
    setPuzzles(createNumberPuzzles(nextSeed, difficulty));
    setIndex(0);
    setResponses([]);
    setWrongAttempts(0);
    setMessage('');
    setStartedAt(performance.now());
    setDurationMs(0);
    setComplete(false);
  };
  const answer = (value: number) => {
    if (complete) return;
    const nextResponses = [...responses, { puzzleIndex: index, answer: value }];
    setResponses(nextResponses);
    if (value !== puzzles[index].answer) {
      setWrongAttempts((previous) => previous + 1);
      setMessage('Not quite. Try one of the remaining choices.');
      return;
    }
    setMessage('Correct.');
    if (index === puzzles.length - 1) {
      const duration = Math.max(1, Math.round(performance.now() - startedAt));
      setDurationMs(duration);
      setComplete(true);
      onSubmit({
        gameType: 'number_puzzle',
        difficulty,
        durationMs: duration,
        seed,
        responses: nextResponses,
      });
      heading.current?.focus();
    } else setIndex((previous) => previous + 1);
  };
  const puzzle = puzzles[index];
  const score = scorePuzzleResult(wrongAttempts);

  return (
    <section className="gym-game-view" aria-labelledby="puzzle-title">
      <div className="gym-game-topline">
        <div>
          <p className="eyebrow accent">Logic / {difficultyLabels[difficulty]}</p>
          <h2 id="puzzle-title">Number Sequence</h2>
        </div>
        <div className="gym-metrics">
          <span>
            <strong>{Math.min(index + (complete ? 1 : 0), 5)}/5</strong>
            <small>Questions</small>
          </span>
          <span>
            <strong>{wrongAttempts}</strong>
            <small>Misses</small>
          </span>
        </div>
      </div>
      {!complete ? (
        <>
          <p className="gym-instruction">Find the constant step, then choose the next number.</p>
          <div
            className="puzzle-sequence"
            aria-label={`Sequence: ${puzzle.sequence.join(', ')}, then what comes next?`}
          >
            {puzzle.sequence.map((number, sequenceIndex) => (
              <span key={sequenceIndex}>{number}</span>
            ))}
            <span className="puzzle-question" aria-hidden="true">
              ?
            </span>
          </div>
          <div className="puzzle-options" role="group" aria-label="Answer choices">
            {puzzle.options.map((option) => (
              <button
                type="button"
                className="puzzle-option"
                key={option}
                disabled={responses.some(
                  (response) => response.puzzleIndex === index && response.answer === option,
                )}
                onClick={() => answer(option)}
              >
                {option}
              </button>
            ))}
          </div>
          <p className="gym-feedback" aria-live="polite">
            {message}
          </p>
          <button type="button" className="btn btn-secondary" onClick={restart}>
            Restart puzzle
          </button>
        </>
      ) : (
        <div className="gym-completion" aria-live="polite">
          <p className="eyebrow accent">Puzzle set complete</p>
          <h3 ref={heading} tabIndex={-1}>
            Good reasoning.
          </h3>
          <p>
            {score.score} points · {score.accuracy}% accuracy · {formatDuration(durationMs)}
          </p>
          <ResultNotice status={saveStatus} error={saveError} onRetry={onRetrySave} />
          <GameActions onRestart={restart} onExit={onExit} />
        </div>
      )}
    </section>
  );
}

function ReactionTest(props: GameProps) {
  const { difficulty, onSubmit, onExit, saveStatus, saveError, onRetrySave } = props;
  const [game, setGame] = useState<ReactionGameState>(createReactionGame);
  const [startedAt, setStartedAt] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const signalAt = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const [roundInterrupted, setRoundInterrupted] = useState(false);
  useEffect(() => {
    const clearSignal = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
    const interrupt = () => {
      if (!document.hidden) return;
      setGame((current) => (current.phase === 'complete' ? current : createReactionGame()));
      clearSignal();
      setRoundInterrupted(true);
    };
    document.addEventListener('visibilitychange', interrupt);
    return () => {
      document.removeEventListener('visibilitychange', interrupt);
      clearSignal();
    };
  }, []);

  const beginRound = () => {
    setGame((current) => beginReactionRound(current));
    const waits: Record<BrainGymDifficulty, [number, number]> = {
      easy: [1800, 4500],
      medium: [1500, 4100],
      hard: [1200, 3700],
    };
    const [minimum, maximum] = waits[difficulty];
    timer.current = setTimeout(
      () => {
        timer.current = null;
        if (document.hidden) return;
        signalAt.current = performance.now();
        setGame((current) => showReactionSignal(current));
      },
      minimum + Math.floor(Math.random() * (maximum - minimum + 1)),
    );
  };
  const start = () => {
    if (game.phase !== 'ready' || document.hidden) return;
    setRoundInterrupted(false);
    if (game.reactionTimesMs.length === 0) setStartedAt(performance.now());
    beginRound();
  };
  const react = () => {
    const nextGame = recordReactionClick(game, performance.now(), signalAt.current);
    if (nextGame.falseStarts > 5) {
      restart();
      setRoundInterrupted(true);
      return;
    }
    setGame(nextGame);
    if (nextGame.phase === 'false-start' || nextGame.phase === 'invalid') {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(beginRound, 700);
      return;
    }
    if (nextGame.phase === 'complete') {
      const duration = Math.max(1, Math.round(performance.now() - startedAt));
      setDurationMs(duration);
      onSubmit({
        gameType: 'reaction_test',
        difficulty,
        durationMs: duration,
        reactionTimesMs: nextGame.reactionTimesMs,
        falseStarts: nextGame.falseStarts,
      });
      heading.current?.focus();
    }
  };
  const restart = () => {
    setRoundInterrupted(false);
    if (timer.current) clearTimeout(timer.current);
    setGame(createReactionGame());
    setDurationMs(0);
    setStartedAt(0);
  };
  const { phase: status, reactionTimesMs: times, falseStarts } = game;
  const score = times.length ? scoreReactionResult(times, falseStarts) : null;
  const label =
    status === 'ready'
      ? times.length
        ? 'Next signal'
        : 'Start test'
      : status === 'waiting'
        ? 'Wait…'
        : status === 'go'
          ? 'NOW'
          : status === 'invalid'
            ? 'Invalid timing'
            : 'Too soon';

  return (
    <section className="gym-game-view" aria-labelledby="reaction-title">
      <div className="gym-game-topline">
        <div>
          <p className="eyebrow accent">Attention / {difficultyLabels[difficulty]}</p>
          <h2 id="reaction-title">Reaction Test</h2>
          {roundInterrupted && status !== 'complete' ? (
            <p role="status">Test interrupted. Start a new attempt.</p>
          ) : null}
        </div>
        <div className="gym-metrics">
          <span>
            <strong>{times.length}/5</strong>
            <small>Signals</small>
          </span>
          <span>
            <strong>{falseStarts}</strong>
            <small>False starts</small>
          </span>
        </div>
      </div>
      <p className="gym-instruction">
        Click only when the panel turns green. This is a game result, not a clinical assessment.
      </p>
      {status !== 'complete' ? (
        <>
          <button
            type="button"
            className={`reaction-surface reaction-${status}`}
            onClick={status === 'ready' ? start : react}
            aria-label={label}
          >
            <span>{label}</span>
          </button>
          <p className="gym-feedback" aria-live="polite">
            {status === 'false-start'
              ? 'That click was before the signal. Wait for green.'
              : status === 'invalid'
                ? 'That timing was outside the valid range. Another round is starting.'
                : times.length
                  ? `Last reaction: ${times[times.length - 1]} ms`
                  : 'Five valid reactions complete the test.'}
          </p>
          <button type="button" className="btn btn-secondary" onClick={restart}>
            Restart test
          </button>
        </>
      ) : (
        <div className="gym-completion" aria-live="polite">
          <p className="eyebrow accent">Five signals completed</p>
          <h3 ref={heading} tabIndex={-1}>
            Average {score?.averageMs} ms
          </h3>
          <p>
            {score?.score} points · {score?.accuracy}% valid signals · {formatDuration(durationMs)}
          </p>
          <p className="reaction-history">
            Attempts: {times.map((time) => `${time} ms`).join(' · ')}
          </p>
          <ResultNotice status={saveStatus} error={saveError} onRetry={onRetrySave} />
          <GameActions onRestart={restart} onExit={onExit} />
        </div>
      )}
    </section>
  );
}

function AttentionScan({
  difficulty,
  onSubmit,
  onExit,
  saveStatus,
  saveError,
  onRetrySave,
}: GameProps) {
  const [seed, setSeed] = useState(newSeed);
  const [selections, setSelections] = useState<number[]>([]);
  const [startedAt, setStartedAt] = useState(() => performance.now());
  const rounds = createAttentionRounds(seed, difficulty);
  const round = rounds[selections.length];
  const correct = selections.filter(
    (selection, index) => selection === rounds[index].answer,
  ).length;
  const score = scoreAttentionResult(correct);
  const heading = useRef<HTMLHeadingElement>(null);
  const complete = !round;

  useEffect(() => {
    heading.current?.focus();
  }, [complete]);

  const choose = (choice: number) => {
    const next = [...selections, choice];
    setSelections(next);
    if (next.length === rounds.length) {
      onSubmit({
        gameType: 'attention_scan',
        difficulty,
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        seed,
        selections: next,
      });
    }
  };

  const restart = () => {
    setSeed(newSeed());
    setSelections([]);
    setStartedAt(performance.now());
    heading.current?.focus();
  };

  return (
    <section className="gym-game-view gym-attention-view" aria-labelledby="attention-title">
      <h2 id="attention-title" tabIndex={-1} ref={heading}>
        Attention Scan
      </h2>
      {round ? (
        <>
          <p>Choose the code that matches exactly. Each round accepts one answer.</p>
          <p aria-live="polite">
            Round {selections.length + 1} of {rounds.length} · Correct {correct} · Incorrect{' '}
            {selections.length - correct}
          </p>
          <p className="gym-instruction" aria-live="polite">
            Target code <strong>{round.target}</strong>
          </p>
          <div className="puzzle-options" role="group" aria-label="Code choices">
            {round.options.map((code, index) => (
              <button
                className="puzzle-option"
                type="button"
                key={index}
                onClick={() => choose(index)}
              >
                {code}
              </button>
            ))}
          </div>
          <button className="btn btn-secondary" type="button" onClick={restart}>
            Restart scan
          </button>
        </>
      ) : (
        <div className="gym-completion">
          <h3>Scan complete</h3>
          <p>
            {correct} of {rounds.length} correct · {score.score} points · {score.accuracy}% accuracy
          </p>
          <ResultNotice status={saveStatus} error={saveError} onRetry={onRetrySave} />
          <GameActions onRestart={restart} onExit={onExit} />
        </div>
      )}
    </section>
  );
}

export function BrainGymPage({ onNavigate }: { onNavigate?: (page: 'dashboard') => void }) {
  const [difficulty, setDifficulty] = useState<BrainGymDifficulty>('easy');
  const [activeGame, setActiveGame] = useState<ActiveGame>(null);
  const [results, setResults] = useState<BrainGymResult[]>([]);
  const [personalBests, setPersonalBests] = useState<BrainGymResult[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState('');
  const [pendingSubmission, setPendingSubmission] = useState<BrainGymSubmission | null>(null);

  const loadResults = async () => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const response = await fetch(`${API_BASE_URL}/brain-gym/results?limit=50`, {
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Your game history could not be loaded.');
      const payload = (await response.json()) as {
        success?: boolean;
        data?: BrainGymResult[];
        personalBests?: BrainGymResult[];
      };
      if (!payload.success || !Array.isArray(payload.data) || !Array.isArray(payload.personalBests))
        throw new Error('The game history response was invalid.');
      setResults(payload.data);
      setPersonalBests(payload.personalBests);
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : 'Your game history could not be loaded.',
      );
    } finally {
      setHistoryLoading(false);
    }
  };
  useEffect(() => {
    void loadResults();
  }, []);

  const saveResult = async (submission: BrainGymSubmission) => {
    setPendingSubmission(submission);
    setSaveStatus('saving');
    setSaveError('');
    try {
      const response = await fetch(`${API_BASE_URL}/brain-gym/results`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission),
      });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: BrainGymResult;
        message?: string;
      };
      if (!response.ok || !payload.success || !payload.data)
        throw new Error(payload.message ?? 'Your game result could not be saved.');
      setSaveStatus('saved');
      await loadResults();
    } catch (error) {
      setSaveStatus('error');
      setSaveError(error instanceof Error ? error.message : 'Your game result could not be saved.');
    }
  };
  const resetToDashboard = () => {
    setActiveGame(null);
    setSaveStatus('idle');
    setSaveError('');
    setPendingSubmission(null);
  };
  const retrySave = () => {
    if (pendingSubmission) void saveResult(pendingSubmission);
  };

  return (
    <div className="page-stack brain-gym-page">
      <section className="gym-hero">
        <div className="gym-hero-copy">
          <p className="eyebrow accent">A little practice, often</p>
          <h2>Brain Gym</h2>
          <p>
            Short games for memory, logic and reaction. Your saved results stay private to your
            account.
          </p>
        </div>
        <div className="gym-hero-mark" aria-hidden="true">
          <span>BG</span>
          <i>✦</i>
          <i>●</i>
          <i>▲</i>
        </div>
      </section>
      {activeGame ? (
        <>
          <div className="gym-active-toolbar">
            <button type="button" className="btn btn-secondary" onClick={resetToDashboard}>
              ← All games
            </button>
            <DifficultyControl value={difficulty} onChange={setDifficulty} disabled />
          </div>
          {activeGame === 'memory_match' ? (
            <MemoryMatch
              key={`${activeGame}-${difficulty}`}
              difficulty={difficulty}
              onSubmit={saveResult}
              onExit={resetToDashboard}
              saveStatus={saveStatus}
              saveError={saveError}
              onRetrySave={retrySave}
            />
          ) : null}
          {activeGame === 'number_puzzle' ? (
            <NumberPuzzle
              key={`${activeGame}-${difficulty}`}
              difficulty={difficulty}
              onSubmit={saveResult}
              onExit={resetToDashboard}
              saveStatus={saveStatus}
              saveError={saveError}
              onRetrySave={retrySave}
            />
          ) : null}
          {activeGame === 'attention_scan' ? (
            <AttentionScan
              difficulty={difficulty}
              onSubmit={saveResult}
              onExit={resetToDashboard}
              saveStatus={saveStatus}
              saveError={saveError}
              onRetrySave={retrySave}
            />
          ) : null}
          {activeGame === 'reaction_test' ? (
            <ReactionTest
              key={`${activeGame}-${difficulty}`}
              difficulty={difficulty}
              onSubmit={saveResult}
              onExit={resetToDashboard}
              saveStatus={saveStatus}
              saveError={saveError}
              onRetrySave={retrySave}
            />
          ) : null}
        </>
      ) : (
        <>
          <div className="gym-dashboard-controls">
            <div>
              <p className="eyebrow">Choose a session</p>
              <h3>Pick your next challenge</h3>
            </div>
            <DifficultyControl value={difficulty} onChange={setDifficulty} />
          </div>
          <div className="gym-game-list">
            {games.map((game, index) => {
              const best = personalBests.find((result) => result.gameType === game.id);
              return (
                <article
                  className="gym-game-card"
                  key={game.id}
                  style={{ animationDelay: `${index * 70}ms` }}
                >
                  <div className={`gym-game-symbol gym-symbol-${game.id}`} aria-hidden="true">
                    {game.symbol}
                  </div>
                  <div className="gym-game-copy">
                    <p className="eyebrow">{game.category}</p>
                    <h3>{game.title}</h3>
                    <p>{game.description}</p>
                    <small>{game.instructions}</small>
                  </div>
                  <div className="gym-game-card-footer">
                    <div className="gym-best-score">
                      {historyLoading ? (
                        <span className="gym-skeleton" aria-label="Loading best score" />
                      ) : historyError ? (
                        <small>Score unavailable</small>
                      ) : best ? (
                        <>
                          <strong>{best.score}</strong>
                          <small>Best · {difficultyLabels[best.difficulty]}</small>
                        </>
                      ) : (
                        <>
                          <strong>—</strong>
                          <small>No saved score</small>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setSaveStatus('idle');
                        setSaveError('');
                        setActiveGame(game.id);
                      }}
                    >
                      Play
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <section className="gym-history" aria-labelledby="gym-history-title">
            <div className="gym-section-heading">
              <div>
                <p className="eyebrow">Your practice</p>
                <h3 id="gym-history-title">Recent results</h3>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void loadResults()}
                disabled={historyLoading}
              >
                Refresh
              </button>
            </div>
            {historyLoading ? (
              <p className="gym-history-state" role="status">
                Loading your results…
              </p>
            ) : historyError ? (
              <div className="gym-history-state gym-history-error" role="alert">
                <span>{historyError}</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void loadResults()}
                >
                  Try again
                </button>
              </div>
            ) : results.length === 0 ? (
              <p className="gym-history-state">
                No completed games yet. Your saved results will appear here.
              </p>
            ) : (
              <div className="gym-history-table-wrap">
                <table className="gym-history-table">
                  <thead>
                    <tr>
                      <th scope="col">Game</th>
                      <th scope="col">Difficulty</th>
                      <th scope="col">Score</th>
                      <th scope="col">Accuracy</th>
                      <th scope="col">Time</th>
                      <th scope="col">Completed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.slice(0, 8).map((result) => (
                      <tr key={result.id}>
                        <td>{gameLabels[result.gameType]}</td>
                        <td>{difficultyLabels[result.difficulty]}</td>
                        <td>{result.score}</td>
                        <td>{result.accuracy}%</td>
                        <td>{formatDuration(result.durationMs)}</td>
                        <td>
                          {new Intl.DateTimeFormat(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(new Date(result.createdAt))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="gym-disclaimer">
            Reaction times and scores are game measurements only, not medical or clinical
            assessments.
          </p>
        </>
      )}
      {onNavigate ? (
        <button
          type="button"
          className="gym-dashboard-link"
          onClick={() => onNavigate('dashboard')}
        >
          Return to dashboard
        </button>
      ) : null}
    </div>
  );
}
