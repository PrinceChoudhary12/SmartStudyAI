import { AcademicOverview } from '../components/layout/AcademicOverview';
import { WorkspaceIcon } from '../components/ui/WorkspaceIcon';
import { ProgressSnapshot } from './ProgressPages';
import { useEffect, useMemo, useState } from 'react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

type DashboardPageProps = {
  onNavigate: (pageId: string) => void;
  userName: string;
};

type Subject = { id: string; name: string; description: string | null; color: string | null };
type PlannerTask = {
  id: string;
  title: string;
  dueAt: string | null;
  completedAt: string | null;
  subjectId: string | null;
};
type StudySession = {
  id: string;
  sessionType: string;
  durationSeconds: number;
  completed: boolean;
  createdAt: string;
  subjectId: string | null;
};
type Profile = {
  course: string;
  specialization: string | null;
  educationLevel: string;
  currentYear: string | null;
  currentTerm: string | null;
  subjectNames: string[];
};

function shortDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

function formatStudyTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

export function DashboardPage({ onNavigate, userName }: DashboardPageProps) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [tasks, setTasks] = useState<PlannerTask[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [practice, setPractice] = useState<{
    quizzes: number;
    decks: number;
    bests: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [profileResponse, subjectResponse, taskResponse, sessionResponse] = await Promise.all(
          [
            fetch(`${API_BASE_URL}/profile`, { credentials: 'include' }),
            fetch(`${API_BASE_URL}/subjects`, { credentials: 'include' }),
            fetch(`${API_BASE_URL}/planner/tasks?filter=open&limit=100`, {
              credentials: 'include',
            }),
            fetch(`${API_BASE_URL}/study-sessions`, { credentials: 'include' }),
          ],
        );
        if (
          [profileResponse, subjectResponse, taskResponse, sessionResponse].some(
            (response) => !response.ok,
          )
        ) {
          throw new Error('Some dashboard data could not be loaded. Refresh to try again.');
        }
        const [profilePayload, subjectPayload, taskPayload, sessionPayload] = (await Promise.all([
          profileResponse.json(),
          subjectResponse.json(),
          taskResponse.json(),
          sessionResponse.json(),
        ])) as [
          { data?: Profile | null },
          { data?: Subject[] },
          { data?: PlannerTask[] },
          { data?: StudySession[] },
        ];
        if (!active) return;
        setProfile(profilePayload.data ?? null);
        setSubjects(subjectPayload.data ?? []);
        setTasks(taskPayload.data ?? []);
        setSessions(sessionPayload.data ?? []);
      } catch (requestError) {
        if (active)
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Dashboard data could not be loaded.',
          );
      } finally {
        if (active) setLoading(false);
      }
    };
    const loadPractice = async () => {
      try {
        const responses = await Promise.all(
          ['/quizzes', '/flashcard-decks', '/brain-gym/results?limit=1'].map((path) =>
            fetch(`${API_BASE_URL}${path}`, { credentials: 'include' }),
          ),
        );
        if (responses.some((response) => !response.ok)) return;
        const [quizzes, decks, gym] = await Promise.all(
          responses.map((response) => response.json()),
        );
        if (active)
          setPractice({
            quizzes: quizzes.data.length,
            decks: decks.data.length,
            bests: gym.personalBests.length,
          });
      } catch {
        // The dashboard's practice links stay available if their summaries cannot load.
      }
    };
    void loadPractice();
    void load();
    return () => {
      active = false;
    };
  }, []);

  const subjectNames = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject.name])),
    [subjects],
  );
  const studySeconds = sessions
    .filter((session) => session.completed)
    .reduce((sum, session) => sum + session.durationSeconds, 0);
  const datedTasks = tasks
    .filter((task) => task.dueAt !== null)
    .sort((a, b) => Date.parse(a.dueAt ?? '') - Date.parse(b.dueAt ?? ''))
    .slice(0, 5);
  const now = new Date();
  const today = now.toDateString();
  const dueToday = tasks.filter(
    (task) => task.dueAt && new Date(task.dueAt).toDateString() === today,
  ).length;
  const recentSessions = [...sessions]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  return (
    <div className="page-stack product-page dashboard-page">
      <section className="dashboard-welcome">
        <div>
          <p className="dashboard-date">
            {new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(new Date())}
          </p>
          <h2>Study overview</h2>
          <p>
            {profile
              ? `${profile.course}${profile.specialization ? ` · ${profile.specialization}` : ''}`
              : `Welcome, ${userName}.`}
          </p>
          {profile && (profile.currentYear || profile.currentTerm) ? (
            <p>{[profile.currentYear, profile.currentTerm].filter(Boolean).join(' · ')}</p>
          ) : null}
        </div>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('study')}>
          Start a study session
        </button>
      </section>

      {error ? (
        <section className="inline-error-panel" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => window.location.reload()}
          >
            Refresh dashboard
          </button>
        </section>
      ) : null}

      <div className="dashboard-columns">
        <section className="dashboard-panel" aria-labelledby="dashboard-plan-heading">
          <div className="section-heading">
            <div>
              <h3 id="dashboard-plan-heading">Deadlines</h3>
            </div>
            <button type="button" className="text-action" onClick={() => onNavigate('planner')}>
              Open planner
            </button>
          </div>
          {loading ? (
            <p className="inline-state" role="status">
              Loading your plan…
            </p>
          ) : datedTasks.length ? (
            <ul className="dashboard-list">
              {datedTasks.map((task) => (
                <li key={task.id}>
                  <span className="task-marker" />
                  <div>
                    <strong>{task.title}</strong>
                    <small>
                      {task.subjectId
                        ? (subjectNames.get(task.subjectId) ?? 'Subject')
                        : 'Personal task'}
                    </small>
                  </div>
                  <time dateTime={task.dueAt ?? undefined}>
                    {task.dueAt && Date.parse(task.dueAt) < now.getTime() ? 'Overdue · ' : ''}
                    {task.dueAt && shortDate(task.dueAt)}
                  </time>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <h3>No scheduled deadlines</h3>
              <p>Add a due date to a study task to see it here.</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('planner')}
              >
                Plan a task
              </button>
            </div>
          )}
        </section>
        <section className="dashboard-panel" aria-labelledby="dashboard-subjects-heading">
          <div className="section-heading">
            <div>
              <h3 id="dashboard-subjects-heading">Subjects</h3>
            </div>
            <button type="button" className="text-action" onClick={() => onNavigate('subjects')}>
              Manage
            </button>
          </div>
          {loading ? (
            <p className="inline-state" role="status">
              Loading subjects…
            </p>
          ) : subjects.length ? (
            <ul className="dashboard-list">
              {subjects.slice(0, 5).map((subject) => (
                <li key={subject.id}>
                  <span
                    className="subject-swatch"
                    style={{ backgroundColor: subject.color ?? undefined }}
                  />
                  <div>
                    <strong>{subject.name}</strong>
                    <small>{subject.description || 'No description added'}</small>
                  </div>
                  <button type="button" className="text-action" onClick={() => onNavigate('study')}>
                    Study
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <h3>Start with a subject</h3>
              <p>Add the topics you want to keep in one place.</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('subjects')}
              >
                Add subject
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="dashboard-panel" aria-labelledby="dashboard-activity-heading">
        <div className="section-heading">
          <div>
            <h3 id="dashboard-activity-heading">Recent study sessions</h3>
          </div>
          {recentSessions.length > 0 && (
            <button type="button" className="text-action" onClick={() => onNavigate('study')}>
              Study timer
            </button>
          )}
        </div>
        {loading ? (
          <p className="inline-state" role="status">
            Loading recent activity…
          </p>
        ) : recentSessions.length ? (
          <ul className="dashboard-list dashboard-session-list">
            {recentSessions.map((session) => (
              <li key={session.id}>
                <span className="session-marker" />
                <div>
                  <strong>{session.sessionType.replace('_', ' ')}</strong>
                  <small>
                    {session.subjectId
                      ? (subjectNames.get(session.subjectId) ?? 'Subject')
                      : 'No subject selected'}
                  </small>
                </div>
                <span>{formatStudyTime(session.durationSeconds)}</span>
                <time dateTime={session.createdAt}>{shortDate(session.createdAt)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-state">
            <h3>Your study history starts here</h3>
            <p>Completed focus sessions will appear here after you use the timer.</p>
            <button type="button" className="btn btn-secondary" onClick={() => onNavigate('study')}>
              Open study timer
            </button>
          </div>
        )}
      </section>
      <section className="dashboard-actions" aria-labelledby="dashboard-actions-heading">
        <h3 id="dashboard-actions-heading">Quick actions</h3>
        <div className="dashboard-quick-actions">
          <button type="button" onClick={() => onNavigate('planner')}>
            <WorkspaceIcon name="planner" />
            <strong>Add a task</strong>
            <small>Plan your next deadline</small>
          </button>
          <button type="button" onClick={() => onNavigate('quizzes')}>
            <WorkspaceIcon name="quizzes" />
            <strong>Practice a quiz</strong>
            <small>{practice ? `${practice.quizzes} saved quizzes` : 'Open quizzes'}</small>
          </button>
          <button type="button" onClick={() => onNavigate('flashcards')}>
            <WorkspaceIcon name="flashcards" />
            <strong>Review cards</strong>
            <small>{practice ? `${practice.decks} saved decks` : 'Open flashcards'}</small>
          </button>
          <button type="button" onClick={() => onNavigate('brain-gym')}>
            <WorkspaceIcon name="brain-gym" />
            <strong>Brain Gym</strong>
            <small>
              {practice ? `Personal bests in ${practice.bests} games` : 'Open Brain Gym'}
            </small>
          </button>
        </div>
      </section>

      <AcademicOverview />
      <ProgressSnapshot />
      <section className="dashboard-stats" aria-label="Study summary">
        <article>
          <p>Completed study time</p>
          <strong>{loading ? '—' : formatStudyTime(studySeconds)}</strong>
          <small>
            {loading
              ? 'Loading activity'
              : `${sessions.filter((session) => session.completed).length} saved sessions`}
          </small>
        </article>
        <article>
          <p>Your subjects</p>
          <strong>{loading ? '—' : subjects.length}</strong>
          <small>
            {loading
              ? 'Loading subjects'
              : subjects.length
                ? 'Ready to study'
                : 'Add your first subject'}
          </small>
        </article>
        <article>
          <p>Open tasks</p>
          <strong>{loading ? '—' : tasks.length}</strong>
          <small>
            {loading ? 'Loading plan' : dueToday ? `${dueToday} due today` : 'Nothing due today'}
          </small>
        </article>
      </section>
    </div>
  );
}
