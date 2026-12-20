import { feedback } from '../lib/feedback';
import { Link } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

type SessionType = 'focus' | 'short_break' | 'long_break';

type StudySession = {
  id: string;
  sessionType: SessionType;
  durationSeconds: number;
  completed: boolean;
  createdAt: string;
  subjectId?: string | null;
  chapterId?: string | null;
};

type Subject = {
  id: string;
  name: string;
  description?: string | null;
  color?: string | null;
};

const defaultDurations: Record<SessionType, number> = {
  focus: 25 * 60,
  short_break: 5 * 60,
  long_break: 15 * 60,
};

function formatSeconds(totalSeconds: number) {
  const mins = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0');
  const secs = (totalSeconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

type Timer = { id: string; mode: SessionType; remaining: number; deadline: number | null };
function readTimer(key: string): Timer | null {
  try {
    const item = JSON.parse(localStorage.getItem(key) ?? 'null') as Timer | null;
    return item &&
      Object.hasOwn(defaultDurations, item.mode) &&
      typeof item.id === 'string' &&
      Number.isFinite(item.remaining) &&
      (item.deadline === null || Number.isFinite(item.deadline))
      ? item
      : null;
  } catch {
    return null;
  }
}
const timeLeft = (timer: Timer) =>
  timer.deadline === null
    ? timer.remaining
    : Math.max(0, Math.ceil((timer.deadline - Date.now()) / 1000));

export function StudyPage({ userId }: { userId: string }) {
  const timerKey = `studora-timer-${userId}`;
  const [timer, setTimer] = useState(() => readTimer(timerKey));
  const [mode, setMode] = useState<SessionType>(timer?.mode ?? 'focus');
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    timer ? timeLeft(timer) : defaultDurations.focus,
  );
  const isRunning = timer?.deadline != null && remainingSeconds > 0;
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [savingSession, setSavingSession] = useState(false);
  const saving = useRef(false);
  const startingId = useRef<string | null>(null);
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    let active = true;
    const loadStudyData = async () => {
      try {
        const [subjectResponse, sessionResponse] = await Promise.all([
          fetch(`${API_BASE_URL}/subjects`, { credentials: 'include' }),
          fetch(`${API_BASE_URL}/study-sessions`, { credentials: 'include' }),
        ]);
        if (!subjectResponse.ok || !sessionResponse.ok)
          throw new Error('Study data could not be loaded.');
        const [subjectPayload, sessionPayload] = (await Promise.all([
          subjectResponse.json(),
          sessionResponse.json(),
        ])) as [{ data?: Subject[] }, { data?: StudySession[] }];
        if (active) {
          setSubjects(subjectPayload.data ?? []);
          setSessions(sessionPayload.data ?? []);
        }
      } catch (requestError) {
        if (active)
          setSessionError(
            requestError instanceof Error
              ? requestError.message
              : 'Study data could not be loaded.',
          );
      } finally {
        if (active) setSessionsLoading(false);
      }
    };
    void loadStudyData();
    return () => {
      active = false;
    };
  }, []);

  const keepTimer = useCallback(
    (value: Timer | null) => {
      setTimer(value);
      try {
        if (value) localStorage.setItem(timerKey, JSON.stringify(value));
        else localStorage.removeItem(timerKey);
      } catch {
        /* The timer still runs in this tab. */
      }
    },
    [timerKey],
  );

  const saveCompletedSession = useCallback(
    async (current: Timer) => {
      const durationSeconds = defaultDurations[current.mode] - timeLeft(current);
      if (!durationSeconds || saving.current) return;
      saving.current = true;
      setSavingSession(true);
      setSessionError('');
      const paused = {
        ...current,
        remaining: Math.max(0, defaultDurations[current.mode] - durationSeconds),
        deadline: null,
      };
      keepTimer(paused);
      try {
        const response = await fetch(`${API_BASE_URL}/study-sessions/${current.id}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            durationSeconds,
            completed: true,
            endedAt: new Date().toISOString(),
          }),
        });
        if (!response.ok)
          throw new Error(
            'Session could not be saved. Your timer is paused. Try Finish session again.',
          );
        const { data } = (await response.json()) as { data: StudySession };
        setLastSavedAt(data.createdAt);
        setSessions((rows) => [data, ...rows.filter((row) => row.id !== data.id)]);
        keepTimer(null);
        setRemainingSeconds(defaultDurations[current.mode]);
        feedback('success', 'Study session saved.');
      } catch (requestError) {
        setSessionError(
          requestError instanceof Error ? requestError.message : 'Session could not be saved.',
        );
      } finally {
        saving.current = false;
        setSavingSession(false);
      }
    },
    [keepTimer],
  );

  useEffect(() => {
    if (!timer || timer.deadline === null) return;
    const tick = () => {
      const left = timeLeft(timer);
      setRemainingSeconds(left);
      if (!left) void saveCompletedSession(timer);
    };
    const interval = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    tick();
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [timer, saveCompletedSession]);

  const modeLabel = { focus: 'Focus', short_break: 'Short break', long_break: 'Long break' }[mode];
  const handleModeChange = (nextMode: SessionType) => {
    if (timer || saving.current) return;
    setMode(nextMode);
    setRemainingSeconds(defaultDurations[nextMode]);
  };

  const toggleRunning = async () => {
    if (saving.current) return;
    if (timer) {
      const left = timeLeft(timer);
      if (!left) return;
      setRemainingSeconds(left);
      keepTimer({
        ...timer,
        remaining: left,
        deadline: isRunning ? null : Date.now() + left * 1000,
      });
      feedback('info', isRunning ? 'Timer paused.' : 'Timer resumed.');
      return;
    }
    saving.current = true;
    setSavingSession(true);
    setSessionError('');
    try {
      const id = (startingId.current ??= crypto.randomUUID());
      const res = await fetch(`${API_BASE_URL}/study-sessions`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientSessionId: id,
          sessionType: mode,
          durationSeconds: defaultDurations[mode],
          subjectId: selectedSubjectId || undefined,
          completed: false,
        }),
      });
      if (!res.ok) throw new Error('Could not start the timer. Try again.');
      keepTimer({
        id,
        mode,
        remaining: defaultDurations[mode],
        deadline: Date.now() + defaultDurations[mode] * 1000,
      });
      startingId.current = null;
      feedback('info', 'Timer started.');
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Could not start the timer.');
    } finally {
      saving.current = false;
      setSavingSession(false);
    }
  };

  const resetTimer = () => {
    if (timer && !window.confirm('Reset this timer and discard its elapsed time?')) return;
    keepTimer(null);
    setRemainingSeconds(defaultDurations[mode]);
  };

  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow accent">Learn</p>
          <h2>Study timer</h2>
          <p>Focus and recovery blocks saved to your study history.</p>
        </div>
        <Link className="btn btn-secondary" to="/assistant?mode=notes">
          Summarize study notes
        </Link>
      </header>
      {sessionError ? (
        <p className="inline-error" role="alert">
          {sessionError}
        </p>
      ) : null}

      <div className="content-grid">
        <Card title="Timer">
          <div className="study-timer-controls">
            <div className="study-mode-tabs" role="group" aria-label="Timer mode">
              {(['focus', 'short_break', 'long_break'] as SessionType[]).map((item) => (
                <Button
                  key={item}
                  type="button"
                  variant={mode === item ? 'primary' : 'secondary'}
                  onClick={() => handleModeChange(item)}
                  disabled={Boolean(timer) || savingSession}
                >
                  {item === 'focus'
                    ? 'Focus'
                    : item === 'short_break'
                      ? 'Short break'
                      : 'Long break'}
                </Button>
              ))}
            </div>

            <div className="timer-display" aria-live="off">
              {formatSeconds(remainingSeconds)}
            </div>

            <div className="timer-actions">
              <Button type="button" onClick={toggleRunning} disabled={savingSession}>
                {isRunning ? 'Pause' : timer ? 'Resume' : 'Start'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={resetTimer}
                disabled={savingSession}
              >
                Reset
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={!timer || savingSession || remainingSeconds === defaultDurations[mode]}
                onClick={() => {
                  if (timer) void saveCompletedSession(timer);
                }}
              >
                Finish session
              </Button>
            </div>

            <p className="inline-state">
              {modeLabel} ·{' '}
              {savingSession ? 'Working…' : isRunning ? 'Running' : timer ? 'Paused' : 'Ready'}
              {timer?.deadline && (
                <>
                  {' '}
                  · Ends at{' '}
                  {new Date(timer.deadline).toLocaleTimeString(undefined, {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </>
              )}
            </p>
            <progress
              aria-label="Session progress"
              value={defaultDurations[mode] - remainingSeconds}
              max={defaultDurations[mode]}
            />
            <p className="inline-state">
              If the browser suspends this app, the timer catches up when you reopen it.
            </p>

            <label style={{ display: 'grid', gap: 8 }}>
              <span>Subject</span>
              <select
                disabled={Boolean(timer) || savingSession}
                value={selectedSubjectId}
                onChange={(event) => setSelectedSubjectId(event.target.value)}
              >
                <option value="">No subject selected</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
            </label>

            {lastSavedAt ? (
              <small>Last saved session: {new Date(lastSavedAt).toLocaleString()}</small>
            ) : null}
          </div>
        </Card>

        <Card title="Recent sessions">
          <ul className="list-panel" style={{ paddingLeft: 0 }}>
            {sessionsLoading ? (
              <li>
                <p>Loading study history…</p>
              </li>
            ) : null}
            {!sessionsLoading && sessions.length === 0 ? (
              <li>
                <p>No sessions saved yet.</p>
              </li>
            ) : null}
            {sessions.slice(0, 5).map((session) => (
              <li key={session.id}>
                <div>
                  <strong>{session.sessionType}</strong>
                  <p>{session.completed ? 'Completed' : 'In progress'}</p>
                </div>
                <span>{formatSeconds(session.durationSeconds)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
