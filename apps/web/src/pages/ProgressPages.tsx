import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { shiftDay } from '@smartstudy-ai/shared';
import { formattedWhen } from '../lib/academic';

const api = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

async function progressRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${api}/progress${path}`, { credentials: 'include', ...options });
  const payload = await response.json();
  if (!response.ok || !payload.success)
    throw new Error(payload.message ?? 'Progress could not be loaded.');
  return payload.data as T;
}

function useProgress<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError('');
    void progressRequest<T>(path, { signal: controller.signal }).then(
      setData,
      (reason: unknown) => {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : 'Progress could not be loaded.');
      },
    );
    return () => controller.abort();
  }, [path, revision]);
  return { data, error, retry: () => setRevision((current) => current + 1) };
}

type Level = {
  level: number;
  totalXp: number;
  earned: number;
  span: number;
  remaining: number;
  title: string;
  leveledUpToday: boolean;
};
type Achievement = {
  code: string;
  name: string;
  category: string;
  metric: string;
  target: number;
  progress: number;
  unlockedAt: string | null;
};
const metricLabels = {
  studyMinutes: 'Focus minutes',
  sessions: 'Focus sessions',
  quizzes: 'Quizzes',
  reviews: 'Due card reviews',
  tasks: 'Planner tasks',
  games: 'Brain Gym games',
};
type Metric = keyof typeof metricLabels;
type Period = 'daily' | 'weekly';
type Goal = {
  period: Period;
  metric: Metric;
  target: number;
  active: boolean;
  progress: number;
  completion: { achieved: number; target: number } | null;
};
type Completion = {
  id: string;
  period: Period;
  metric: Metric;
  target: number;
  achieved: number;
  startsOn: string;
};
type Summary = {
  level: Level;
  streak: { current: number; longest: number; lastActivityDay: string | null };
  achievements: Achievement[];
  goals: Goal[];
  weeklyActivities: number;
  recentDays: string[];
  today: string;
  timeZone: string;
};

function Notice({ error, retry }: { error: string; retry: () => void }) {
  return error ? (
    <div className="inline-error-panel" role="alert">
      <p>{error}</p>
      <button type="button" className="btn btn-secondary" onClick={retry}>
        Try again
      </button>
    </div>
  ) : (
    <p className="inline-state" role="status">
      Loading progress…
    </p>
  );
}

function XpMeter({ level }: { level: Level }) {
  return (
    <div className="progress-meter">
      {level.leveledUpToday && <span className="progress-level-up">Level up today</span>}
      <strong>
        Level {level.level} · {level.title}
      </strong>
      <progress value={level.earned} max={level.span} aria-label="Experience toward next level" />
      <span>
        {level.totalXp} total XP · {level.remaining} XP to the next level
      </span>
    </div>
  );
}

export function ProgressSnapshot({ profile = false }: { profile?: boolean }) {
  const { data, error, retry } = useProgress<Summary>('/summary');
  const daily = data?.goals.filter((goal) => goal.active && goal.period === 'daily') ?? [];
  const recent = data?.achievements
    .filter((item) => item.unlockedAt)
    .sort((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!))[0];
  return (
    <section className="dashboard-panel progress-panel" aria-label="Learning progress">
      <div className="section-heading">
        <h3>Learning progress</h3>
        <Link className="text-action" to="/progress">
          View progress
        </Link>
      </div>
      {data ? (
        <div className="progress-summary">
          <XpMeter level={data.level} />
          <p>
            <strong>{data.streak.current} day streak</strong>
            <br />
            Longest {data.streak.longest} days
          </p>
          {recent ? (
            <p>
              <strong>Latest achievement</strong>
              <br />
              {recent.name}
            </p>
          ) : null}
          <p>
            <strong>{data.weeklyActivities}</strong>
            <br />
            Qualifying activities this week
          </p>
          {!profile && (
            <div>
              <Link className="text-action" to="/goals">
                {daily.length} active daily goals
              </Link>
              {daily.slice(0, 2).map((goal) => (
                <p key={goal.metric}>
                  {metricLabels[goal.metric]} ·{' '}
                  {goal.completion ? 'Completed' : `${goal.progress} of ${goal.target}`}
                </p>
              ))}
            </div>
          )}
        </div>
      ) : (
        <Notice error={error} retry={retry} />
      )}
    </section>
  );
}

const achievementMetrics: Record<string, string> = {
  study: 'qualified focus sessions',
  quiz: 'qualified quizzes',
  review: 'due card reviews',
  game: 'qualified Brain Gym games',
  streak: 'consecutive study days',
  weekly: 'completed weekly goals',
};

export function AchievementsPage() {
  const summary = useProgress<Summary>('/summary');
  const [category, setCategory] = useState('all');
  const badges = summary.data?.achievements ?? [];
  const categories = [...new Set(badges.map((badge) => badge.category))];
  const gained = badges.filter((badge) => badge.unlockedAt).length;
  return (
    <div className="page-stack product-page progress-page">
      <header className="page-heading">
        <div>
          <h2>Achievements</h2>
          <p>Milestones earned through your study and practice.</p>
        </div>
      </header>
      {summary.data ? (
        <>
          <div className="progress-toolbar">
            <p>
              {gained} of {badges.length} unlocked
            </p>
            <label>
              Category{' '}
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="all">All categories</option>
                {categories.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="progress-badges">
            {badges
              .filter((badge) => category === 'all' || badge.category === category)
              .map((badge) => (
                <details className="dashboard-panel progress-badge" key={badge.code}>
                  <summary>
                    <span aria-hidden="true">{badge.unlockedAt ? '✦' : '◇'}</span> {badge.name}
                  </summary>
                  <p>
                    {badge.category} ·{' '}
                    {badge.unlockedAt
                      ? `Unlocked ${formattedWhen(badge.unlockedAt, summary.data!.timeZone)}`
                      : 'Locked'}
                  </p>
                  <progress value={badge.progress} max={badge.target} aria-label={badge.name} />
                  <p>
                    {badge.progress} of {badge.target} {achievementMetrics[badge.metric]}
                  </p>
                </details>
              ))}
          </div>
        </>
      ) : (
        <Notice error={summary.error} retry={summary.retry} />
      )}
    </div>
  );
}

export function GoalsPage() {
  const summary = useProgress<Summary>('/summary');
  const [page, setPage] = useState(1);
  const history = useProgress<{ entries: Completion[]; hasMore: boolean }>(
    `/goals/history?page=${page}`,
  );
  const [period, setPeriod] = useState<Period>('daily');
  const [metric, setMetric] = useState<Metric>('tasks');
  const [target, setTarget] = useState('1');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  function edit(goal: Goal) {
    setPeriod(goal.period);
    setMetric(goal.metric);
    setTarget(String(goal.target));
  }

  async function save(goal: Pick<Goal, 'period' | 'metric' | 'target' | 'active'>) {
    setSaving(true);
    setFeedback('');
    try {
      await progressRequest('/goals', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(goal),
      });
      setFeedback(goal.active ? 'Goal saved.' : 'Goal paused.');
      summary.retry();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Goal could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save({ period, metric, target: Number(target), active: true });
  }

  return (
    <div className="page-stack product-page progress-page">
      <header className="page-heading">
        <div>
          <h2>Study goals</h2>
          <p>
            Daily goals reset at local midnight. Weekly goals start on Monday
            {summary.data ? ` (${summary.data.timeZone}).` : '.'}
          </p>
        </div>
      </header>
      <form className="dashboard-panel progress-form" onSubmit={submit}>
        <h3>Set a goal</h3>
        <label>
          Period{' '}
          <select value={period} onChange={(event) => setPeriod(event.target.value as Period)}>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </label>
        <label>
          Activity{' '}
          <select value={metric} onChange={(event) => setMetric(event.target.value as Metric)}>
            {Object.entries(metricLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Target{' '}
          <input
            type="number"
            min="1"
            step="1"
            required
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          Save goal
        </button>
        {feedback && <p role="status">{feedback}</p>}
      </form>
      {summary.data ? (
        <div className="dashboard-columns">
          {(['daily', 'weekly'] as const).map((key) => {
            const goals = summary.data!.goals.filter((goal) => goal.period === key);
            return (
              <section className="dashboard-panel progress-panel" key={key}>
                <h3>{key === 'daily' ? 'Daily goals' : 'Weekly goals'}</h3>
                {goals.length ? (
                  goals.map((goal) => (
                    <article className="progress-goal" key={goal.metric}>
                      <strong>{metricLabels[goal.metric]}</strong>
                      <progress
                        max={goal.target}
                        value={Math.min(goal.completion ? goal.target : goal.progress, goal.target)}
                        aria-label={metricLabels[goal.metric]}
                      />
                      <p>
                        {goal.completion
                          ? `Completed · ${goal.completion.achieved} of ${goal.completion.target}`
                          : `${goal.progress} of ${goal.target}`}
                        {goal.active ? '' : ' · Paused'}
                      </p>
                      <div className="progress-toolbar">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => edit(goal)}
                        >
                          Edit goal
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={saving}
                          onClick={() =>
                            void save({
                              period: goal.period,
                              metric: goal.metric,
                              target: goal.target,
                              active: !goal.active,
                            })
                          }
                        >
                          {goal.active ? 'Pause' : 'Activate'}
                        </button>
                      </div>
                    </article>
                  ))
                ) : (
                  <p>No {key} goals yet.</p>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <Notice error={summary.error} retry={summary.retry} />
      )}
      <section className="dashboard-panel progress-panel">
        <h3>Completion history</h3>
        {history.data ? (
          <>
            {history.data.entries.length ? (
              <ul className="progress-list">
                {history.data.entries.map((entry) => (
                  <li key={entry.id}>
                    {entry.startsOn.slice(0, 10)} · {entry.period} · {metricLabels[entry.metric]} ·{' '}
                    {entry.achieved} of {entry.target}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Your completed goals will appear here.</p>
            )}
            <div className="progress-toolbar">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span>Page {page}</span>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={!history.data.hasMore}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          </>
        ) : (
          <Notice error={history.error} retry={history.retry} />
        )}
      </section>
    </div>
  );
}

type Aggregate = {
  metric: string;
  label: string;
  key: string | null;
  count: number;
  total: number;
  average: number | null;
};
type Analytics = {
  aggregates: Aggregate[];
  subjects: { id: string; name: string }[];
  quizHistory: {
    id: string;
    score: number;
    totalPoints: number;
    percentage: number;
    createdAt: string;
    quiz: { title: string };
  }[];
  gameHistory: {
    id: string;
    gameType: string;
    difficulty: string;
    score: number;
    accuracy: number;
    durationMs: number;
    createdAt: string;
  }[];
  revision: { id: string; question: string; quiz: string; misses: number }[];
  gameTrends: {
    game: string;
    difficulty: string;
    bucket: string;
    average: number;
    reactionMs: number | null;
  }[];
  bests: {
    gameType: string;
    difficulty: string;
    _max: { score: number };
    _count: { _all: number };
  }[];
};
const gameNames: Record<string, string> = {
  memory_match: 'Memory Match',
  number_puzzle: 'Number Sequence',
  reaction_test: 'Reaction Test',
  attention_scan: 'Attention Scan',
};
const activityNames: Record<string, string> = {
  study: 'Focus',
  quiz: 'Quiz attempts',
  review: 'Due reviews',
  xp: 'XP earned',
  goal: 'Goal completions',
};
const timeLabel = (seconds: number) =>
  `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`;
type Entry = { id: string; kind: string; xp: number; createdAt: string };

function ExperienceHistory() {
  const [cursor, setCursor] = useState('');
  const history = useProgress<{ entries: Entry[]; nextCursor: string | null }>(
    `/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
  );
  return (
    <section className="dashboard-panel progress-panel">
      <h3>XP history</h3>
      {history.data ? (
        <>
          {history.data.entries.length ? (
            <ul className="progress-list">
              {history.data.entries.map((row) => (
                <li key={row.id}>
                  {row.createdAt.slice(0, 10)} · {activityNames[row.kind] ?? row.kind} · {row.xp} XP
                </li>
              ))}
            </ul>
          ) : (
            <p>No XP activity yet.</p>
          )}
          <div className="progress-toolbar">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!cursor}
              onClick={() => setCursor('')}
            >
              Newest
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!history.data.nextCursor}
              onClick={() => setCursor(history.data!.nextCursor!)}
            >
              Older
            </button>
          </div>
        </>
      ) : (
        <Notice error={history.error} retry={history.retry} />
      )}
    </section>
  );
}

export function ProgressPage() {
  const [range, setRange] = useState('30d');
  const [subject, setSubject] = useState('');
  const [trend, setTrend] = useState('study');
  const [subjectList, setSubjectList] = useState<Analytics['subjects']>([]);
  const summary = useProgress<Summary>('/summary');
  const analytics = useProgress<Analytics>(
    `/analytics?range=${range}${subject ? `&subjectId=${encodeURIComponent(subject)}` : ''}`,
  );
  const data = analytics.data;
  const sum = (label: string) =>
    data?.aggregates.find((row) => row.metric === 'total' && row.label === label);
  const series =
    data?.aggregates.filter((row) => row.metric === 'trend' && row.label === trend).slice(-24) ??
    [];
  const trendValue = (row: Aggregate) => (trend === 'quiz' ? (row.average ?? 0) : row.total);
  const max = Math.max(1, ...series.map(trendValue));
  const subjectRows = data?.aggregates.filter((row) => row.metric === 'subject') ?? [];
  useEffect(() => {
    if (data) setSubjectList(data.subjects);
  }, [data]);
  return (
    <div className="page-stack product-page progress-page">
      <header className="page-heading">
        <div>
          <h2>Progress</h2>
          <p>Your study habits, practice results, and milestones.</p>
        </div>
        <div className="progress-toolbar">
          <Link className="btn btn-secondary" to="/achievements">
            Achievements
          </Link>
          <Link className="btn btn-secondary" to="/goals">
            Study goals
          </Link>
        </div>
        <Link className="btn btn-secondary" to="/assistant?mode=doubt">
          Ask about a study topic
        </Link>
      </header>
      {summary.data ? (
        <section
          className="dashboard-panel progress-panel progress-summary"
          aria-label="Level and streak"
        >
          <XpMeter level={summary.data.level} />
          <div>
            <strong>
              {summary.data.streak.current} day streak · {summary.data.streak.longest} day best
            </strong>
            <p>
              {summary.data.streak.lastActivityDay
                ? `Last qualified day ${summary.data.streak.lastActivityDay}`
                : 'Complete a qualifying focus session, quiz, or due review to start.'}
            </p>
          </div>
        </section>
      ) : (
        <Notice error={summary.error} retry={summary.retry} />
      )}
      {summary.data && (
        <section className="dashboard-panel progress-panel">
          <h3>Study calendar</h3>
          <p>Qualifying study days in your last 30 calendar days.</p>
          <ol className="progress-calendar">
            {Array.from({ length: 30 }, (_, index) => {
              const date = shiftDay(summary.data!.today, index - 29);
              const studied = summary.data!.recentDays.includes(date);
              return (
                <li key={date} className={studied ? 'studied' : ''}>
                  <time dateTime={date} title={date}>
                    <span aria-hidden="true">{date.slice(8)}</span>
                    <span className="progress-visually-hidden">
                      {date} · {studied ? 'Study recorded' : 'No qualifying activity'}
                    </span>
                  </time>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      <div className="progress-toolbar">
        <label>
          Date range{' '}
          <select value={range} onChange={(event) => setRange(event.target.value)}>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="all">All time</option>
          </select>
        </label>
        {subjectList.length > 0 && (
          <label>
            Subject{' '}
            <select value={subject} onChange={(event) => setSubject(event.target.value)}>
              <option value="">All subjects</option>
              {subjectList.map((entry) => (
                <option value={entry.id} key={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {data ? (
        <>
          <section className="dashboard-stats progress-stats" aria-label="Selected period totals">
            {[
              ['Focus time', timeLabel(sum('study')?.total ?? 0)],
              ['Focus sessions', sum('study')?.count ?? 0],
              ['Active days', data.aggregates.find((row) => row.metric === 'days')?.count ?? 0],
              ['Quiz attempts', sum('quiz')?.count ?? 0],
              [
                'Average quiz accuracy',
                sum('quiz') ? `${Math.round(sum('quiz')!.average ?? 0)}%` : '—',
              ],
              ['Due reviews', sum('review')?.count ?? 0],
              ['Brain Gym games', sum('game')?.count ?? 0],
              ['Goals completed', sum('goal')?.count ?? 0],
              ['XP earned', sum('xp')?.total ?? 0],
            ].map(([label, value]) => (
              <article key={label}>
                <p>{label}</p>
                <strong>{value}</strong>
              </article>
            ))}
          </section>
          <section className="dashboard-panel progress-panel">
            <div className="section-heading">
              <h3>Activity over time</h3>
              <label>
                Series{' '}
                <select value={trend} onChange={(event) => setTrend(event.target.value)}>
                  <option value="study">Focus time</option>
                  <option value="quiz">Quiz accuracy</option>
                  <option value="review">Due reviews</option>
                  <option value="xp">XP earned</option>
                </select>
              </label>
            </div>
            {series.length ? (
              <ol className="progress-chart">
                {series.map((row) => (
                  <li key={row.key}>
                    <time dateTime={row.key ?? undefined}>{row.key}</time>
                    <meter
                      value={trendValue(row)}
                      min={0}
                      max={max}
                      aria-label={`${row.key} activity`}
                    />
                    <span>
                      {trend === 'study'
                        ? timeLabel(row.total)
                        : trend === 'quiz'
                          ? `${Math.round(trendValue(row))}%`
                          : row.total}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p>No activity for this series and date range.</p>
            )}
            <p>Dates use your saved time zone. All-time charts show up to 24 recent months.</p>
          </section>
          <section className="dashboard-panel progress-panel">
            <h3>Subject activity</h3>
            {subjectRows.length ? (
              <ul className="progress-list">
                {subjectRows.map((row) => (
                  <li key={`${row.key}:${row.label}`}>
                    <strong>
                      {subjectList.find((item) => item.id === row.key)?.name ??
                        'Unassigned or removed subject'}
                    </strong>
                    {' · '}
                    {activityNames[row.label]} · {row.count}
                    {row.label === 'study'
                      ? ` sessions · ${timeLabel(row.total)}`
                      : row.label === 'quiz'
                        ? ` · ${Math.round(row.average ?? 0)}% average`
                        : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No subject activity in this range.</p>
            )}
          </section>
          <div className="dashboard-columns">
            <section className="dashboard-panel progress-panel">
              <h3>Recent quiz attempts</h3>
              {data.aggregates.find((row) => row.metric === 'best' && row.label === 'quiz') && (
                <p>
                  Best accuracy{' '}
                  {
                    data.aggregates.find((row) => row.metric === 'best' && row.label === 'quiz')!
                      .total
                  }
                  %
                </p>
              )}

              {data.quizHistory.length ? (
                <ul className="progress-list">
                  {data.quizHistory.map((row) => (
                    <li key={row.id}>
                      {row.quiz.title} · {row.score}/{row.totalPoints} points · {row.percentage}% ·{' '}
                      {row.createdAt.slice(0, 10)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No quiz attempts in this range.</p>
              )}
              {data.revision.length > 0 && (
                <details>
                  <summary>Questions to revisit</summary>
                  <ul className="progress-list">
                    {data.revision.map((row) => (
                      <li key={row.id}>
                        {row.question} · {row.quiz} · {row.misses} missed
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
            <section className="dashboard-panel progress-panel">
              <h3>Brain Gym</h3>
              {data.bests.length ? (
                <>
                  <h4>All-time bests by difficulty</h4>
                  <ul className="progress-list">
                    {data.bests.map((row) => (
                      <li key={`${row.gameType}:${row.difficulty}`}>
                        {gameNames[row.gameType]} · {row.difficulty} · {row._max.score} points ·{' '}
                        {row._count._all} games
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              {data.gameHistory.length ? (
                <>
                  <h4>Recent results</h4>
                  <ul className="progress-list">
                    {data.gameHistory.map((row) => (
                      <li key={row.id}>
                        {row.createdAt.slice(0, 10)} · {gameNames[row.gameType]} · {row.score}{' '}
                        points · {row.accuracy}%
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>No game results in this range.</p>
              )}
              {data.gameTrends.length > 0 && (
                <details>
                  <summary>Game score and reaction trends</summary>
                  <ul className="progress-list">
                    {data.gameTrends.map((row) => (
                      <li key={`${row.game}:${row.difficulty}:${row.bucket}`}>
                        {row.bucket} · {gameNames[row.game]} · {row.difficulty} ·{' '}
                        {Math.round(row.average)} average points
                        {row.reactionMs !== null
                          ? ` · ${Math.round(row.reactionMs)} ms average reaction`
                          : ''}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <p>Reaction measurements are reported by your browser.</p>
            </section>
          </div>
        </>
      ) : (
        <Notice error={analytics.error} retry={analytics.retry} />
      )}
      <ExperienceHistory />
    </div>
  );
}
