import { Link } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

export function StudyPage() {
  const [mode, setMode] = useState<SessionType>('focus');
  const [remainingSeconds, setRemainingSeconds] = useState(defaultDurations.focus);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [savingSession, setSavingSession] = useState(false);
  const trackedSession = useRef<Promise<string | null> | null>(null);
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

  const saveCompletedSession = useCallback(async () => {
    setSavingSession(true);
    setSessionError('');
    try {
      const payload = {
        subjectId: selectedSubjectId || undefined,
        sessionType: mode,
        durationSeconds: defaultDurations[mode],
        completed: true,
      };

      const tracked = trackedSession.current;
      trackedSession.current = null;
      const sessionId = await tracked;
      const path = sessionId ? `/study-sessions/${sessionId}` : '/study-sessions';
      const response = await fetch(`${API_BASE_URL}${path}`, {
        method: sessionId ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) throw new Error('Completed session could not be saved.');

      const data = (await response.json()) as { data?: StudySession };
      setLastSavedAt(data.data?.createdAt ?? new Date().toISOString());
      const refreshed = await fetch(`${API_BASE_URL}/study-sessions`, { credentials: 'include' });
      if (refreshed.ok) {
        const result = (await refreshed.json()) as { data?: StudySession[] };
        setSessions(result.data ?? []);
      }
    } catch (requestError) {
      setSessionError(
        requestError instanceof Error
          ? requestError.message
          : 'Completed session could not be saved.',
      );
    } finally {
      setSavingSession(false);
    }
  }, [mode, selectedSubjectId]);

  useEffect(() => {
    if (!isRunning) return;
    if (remainingSeconds === 0) {
      setIsRunning(false);
      void saveCompletedSession();
      return;
    }
    const timer = window.setTimeout(
      () => setRemainingSeconds((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [isRunning, remainingSeconds, saveCompletedSession]);

  const modeLabel = useMemo(() => {
    switch (mode) {
      case 'focus':
        return 'Focus';
      case 'short_break':
        return 'Short break';
      case 'long_break':
        return 'Long break';
      default:
        return 'Focus';
    }
  }, [mode]);

  const handleModeChange = (nextMode: SessionType) => {
    trackedSession.current = null;
    setMode(nextMode);
    setRemainingSeconds(defaultDurations[nextMode]);
    setIsRunning(false);
  };

  const toggleRunning = () => {
    if (isRunning) {
      setIsRunning(false);
      return;
    }
    if (remainingSeconds === 0) setRemainingSeconds(defaultDurations[mode]);
    if (mode === 'focus' && !trackedSession.current) {
      trackedSession.current = fetch(`${API_BASE_URL}/study-sessions`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionType: mode,
          durationSeconds: defaultDurations[mode],
          subjectId: selectedSubjectId || undefined,
          completed: false,
        }),
      })
        .then(async (response) =>
          response.ok ? ((await response.json()) as { data: StudySession }).data.id : null,
        )
        .catch(() => null);
    }
    setIsRunning(true);
  };

  const resetTimer = () => {
    trackedSession.current = null;
    setIsRunning(false);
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
                {isRunning ? 'Pause' : 'Start'}
              </Button>
              <Button type="button" variant="secondary" onClick={resetTimer}>
                Reset
              </Button>
            </div>

            <p className="inline-state">
              Current mode: <strong>{modeLabel}</strong>
            </p>

            <label style={{ display: 'grid', gap: 8 }}>
              <span>Subject</span>
              <select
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
