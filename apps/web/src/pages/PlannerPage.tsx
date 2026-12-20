import { feedback } from '../lib/feedback';
import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';
type Task = {
  id: string;
  title: string;
  description: string | null;
  subjectId: string | null;
  dueAt: string | null;
  completedAt: string | null;
  createdAt: string;
};
type Subject = { id: string; name: string };
type TaskFilter = 'open' | 'all' | 'completed';

function formatDue(value: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(value),
      )
    : 'No deadline';
}

export function PlannerPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filter, setFilter] = useState<TaskFilter>('open');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingTask, setPendingTask] = useState<string>();
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [taskResponse, subjectResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/planner/tasks?filter=all&limit=100`, { credentials: 'include' }),
        fetch(`${API_BASE_URL}/subjects`, { credentials: 'include' }),
      ]);
      if (!taskResponse.ok || !subjectResponse.ok)
        throw new Error('Planner data could not be loaded.');
      const [taskPayload, subjectPayload] = (await Promise.all([
        taskResponse.json(),
        subjectResponse.json(),
      ])) as [{ data?: Task[] }, { data?: Subject[] }];
      setTasks(taskPayload.data ?? []);
      setSubjects(subjectPayload.data ?? []);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Planner data could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const subjectNames = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject.name])),
    [subjects],
  );
  const visibleTasks = tasks.filter(
    (task) =>
      filter === 'all' || (filter === 'completed' ? Boolean(task.completedAt) : !task.completedAt),
  );

  const createTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/planner/tasks`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: description || undefined,
          subjectId: subjectId || undefined,
          dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
        }),
      });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: Task;
        message?: string;
      };
      if (!response.ok || !payload.success || !payload.data)
        throw new Error(payload.message ?? 'Task could not be saved.');
      setTasks((current) => [payload.data!, ...current]);
      feedback('success', 'Task created.');
      setTitle('');
      setDescription('');
      setSubjectId('');
      setDueAt('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Task could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const changeTask = async (task: Task, remove = false) => {
    if (pendingTask) return;
    setPendingTask(task.id);
    setError('');
    const failureMessage = remove ? 'Task could not be deleted.' : 'Task could not be updated.';
    try {
      const response = await fetch(`${API_BASE_URL}/planner/tasks/${task.id}`, {
        method: remove ? 'DELETE' : 'PATCH',
        credentials: 'include',
        ...(remove
          ? {}
          : {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ completed: !task.completedAt }),
            }),
      });
      if (remove) {
        if (!response.ok) throw new Error(failureMessage);
        setTasks((current) => current.filter((item) => item.id !== task.id));
        feedback('success', 'Task deleted.');
        return;
      }
      const payload = (await response.json()) as {
        success?: boolean;
        data?: Task;
        message?: string;
      };
      const saved = payload.data;
      if (!response.ok || !payload.success || !saved)
        throw new Error(payload.message ?? failureMessage);
      setTasks((current) => current.map((item) => (item.id === task.id ? saved : item)));
      feedback('success', saved.completedAt ? 'Task completed.' : 'Task reopened.');
    } catch (error) {
      const message =
        error instanceof TypeError || error instanceof SyntaxError
          ? failureMessage + ' Try again.'
          : error instanceof Error
            ? error.message
            : failureMessage;
      setError(message);
    } finally {
      setPendingTask(undefined);
    }
  };

  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow accent">Organize</p>
          <h2>Study planner</h2>
          <p>Keep deadlines and study tasks in one place.</p>
        </div>
        <Link className="btn btn-secondary" to="/assistant?mode=plan">
          Draft a study plan
        </Link>
      </header>
      <section className="planner-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Plan ahead</p>
            <h3>Add a task</h3>
          </div>
        </div>
        <form className="planner-form" onSubmit={(event) => void createTask(event)}>
          <label className="field-label">
            Task title
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              minLength={2}
              maxLength={150}
              required
              placeholder="e.g. Review organic chemistry"
            />
          </label>
          <label className="field-label">
            Description (optional)
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={1000}
            />
          </label>
          <div className="planner-form-row">
            <label className="field-label">
              Subject
              <select value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
                <option value="">No subject</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Deadline (optional)
              <input
                type="datetime-local"
                value={dueAt}
                onChange={(event) => setDueAt(event.target.value)}
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Add task'}
            </button>
          </div>
        </form>
      </section>
      {error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}
      <section className="planner-panel" aria-labelledby="planner-list-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Your tasks</p>
            <h3 id="planner-list-heading">Plan</h3>
          </div>
          <div className="filter-tabs" role="group" aria-label="Filter tasks">
            {(['open', 'all', 'completed'] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={filter === value}
                className={filter === value ? 'selected' : ''}
                onClick={() => setFilter(value)}
              >
                {value === 'open' ? 'Open' : value === 'all' ? 'All' : 'Completed'}
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <p className="inline-state" role="status">
            Loading your tasks…
          </p>
        ) : visibleTasks.length === 0 ? (
          <div className="empty-state">
            <h3>{filter === 'completed' ? 'No completed tasks yet' : 'Nothing planned here'}</h3>
            <p>
              {tasks.length
                ? 'Try another filter or add a task above.'
                : 'Tasks you add will appear here with their real deadlines.'}
            </p>
          </div>
        ) : (
          <ul className="planner-task-list">
            {visibleTasks.map((task) => (
              <li key={task.id} className={task.completedAt ? 'completed' : ''}>
                <button
                  type="button"
                  className="task-check"
                  aria-label={
                    task.completedAt ? `Mark ${task.title} open` : `Complete ${task.title}`
                  }
                  aria-pressed={Boolean(task.completedAt)}
                  disabled={Boolean(pendingTask)}
                  aria-busy={pendingTask === task.id}
                  onClick={() => void changeTask(task)}
                >
                  {task.completedAt ? '✓' : ''}
                </button>
                <div>
                  <strong>{task.title}</strong>
                  {task.description ? <p>{task.description}</p> : null}
                  <small>
                    {task.subjectId
                      ? (subjectNames.get(task.subjectId) ?? 'Subject')
                      : 'Personal task'}{' '}
                    · {formatDue(task.dueAt)}
                  </small>
                </div>
                <button
                  type="button"
                  className="text-action text-danger"
                  disabled={Boolean(pendingTask)}
                  onClick={() => void changeTask(task, true)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
