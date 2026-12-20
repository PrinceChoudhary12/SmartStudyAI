import { feedback } from '../lib/feedback';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';
type Subject = { id: string; name: string; description: string | null; color: string | null };
type Chapter = { id: string; title: string; description: string | null; position: number };

export function SubjectsPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [chapters, setChapters] = useState<Record<string, Chapter[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [description, setDescription] = useState('');
  const [chapterTitle, setChapterTitle] = useState('');

  const loadSubjects = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/subjects`, { credentials: 'include' });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: Subject[];
        message?: string;
      };
      if (!response.ok || !payload.success)
        throw new Error(payload.message ?? 'Subjects could not be loaded.');
      setSubjects(payload.data ?? []);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Subjects could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void loadSubjects();
  }, []);

  const createSubject = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/subjects`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: subjectName, description: description || undefined }),
      });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: Subject;
        message?: string;
      };
      if (!response.ok || !payload.success || !payload.data)
        throw new Error(payload.message ?? 'Subject could not be created.');
      setSubjects((current) => [payload.data!, ...current]);
      feedback('success', 'Subject added.');
      setSubjectName('');
      setDescription('');
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Subject could not be created.',
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleChapters = async (subjectId: string) => {
    if (expanded === subjectId) {
      setExpanded(null);
      return;
    }
    setExpanded(subjectId);
    if (chapters[subjectId]) return;
    try {
      const response = await fetch(`${API_BASE_URL}/subjects/${subjectId}/chapters`, {
        credentials: 'include',
      });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: Chapter[];
        message?: string;
      };
      if (!response.ok || !payload.success)
        throw new Error(payload.message ?? 'Chapters could not be loaded.');
      setChapters((current) => ({ ...current, [subjectId]: payload.data ?? [] }));
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Chapters could not be loaded.',
      );
    }
  };

  const createChapter = async (event: React.FormEvent<HTMLFormElement>, subjectId: string) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/subjects/${subjectId}/chapters`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: chapterTitle }),
      });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: Chapter;
        message?: string;
      };
      if (!response.ok || !payload.success || !payload.data)
        throw new Error(payload.message ?? 'Chapter could not be created.');
      setChapters((current) => ({
        ...current,
        [subjectId]: [...(current[subjectId] ?? []), payload.data!],
      }));
      setChapterTitle('');
      feedback('success', 'Chapter added.');
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Chapter could not be created.',
      );
    } finally {
      setBusy(false);
    }
  };

  const deleteSubject = async (subject: Subject) => {
    if (busy || !window.confirm(`Delete ${subject.name} and its chapters?`)) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/subjects/${subject.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) throw new Error();
      setSubjects((current) => current.filter((item) => item.id !== subject.id));
      feedback('success', 'Subject deleted.');
    } catch {
      setError('Subject could not be deleted. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow accent">Learn</p>
          <h2>Subjects</h2>
          <p>Organize courses, chapters, and your study material.</p>
        </div>
        <Link className="btn btn-secondary" to="/assistant?mode=explain">
          Explain a subject
        </Link>
      </header>
      <section className="subject-create-panel">
        <div>
          <p className="eyebrow">Your curriculum</p>
          <h3>Add a subject</h3>
        </div>
        <form className="subject-create-form" onSubmit={(event) => void createSubject(event)}>
          <label className="field-label">
            Subject name
            <input
              value={subjectName}
              onChange={(event) => setSubjectName(event.target.value)}
              required
              minLength={2}
              maxLength={100}
            />
          </label>
          <label className="field-label">
            Description (optional)
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Add subject'}
          </button>
        </form>
      </section>
      {error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}
      <section className="subject-list" aria-label="Your subjects">
        {loading ? (
          <p className="inline-state" role="status">
            Loading subjects…
          </p>
        ) : subjects.length === 0 ? (
          <div className="empty-state">
            <h3>No subjects yet</h3>
            <p>Use the form above to add a subject or update your study profile.</p>
          </div>
        ) : (
          subjects.map((subject) => (
            <article className="subject-record" key={subject.id}>
              <div className="subject-record-heading">
                <span
                  className="subject-swatch"
                  style={{ backgroundColor: subject.color ?? undefined }}
                />
                <div>
                  <h3>{subject.name}</h3>
                  <p>{subject.description || 'No description yet'}</p>
                </div>
                <div className="subject-record-actions">
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => void toggleChapters(subject.id)}
                  >
                    {expanded === subject.id ? 'Hide chapters' : 'Chapters'}
                  </button>
                  <button
                    type="button"
                    className="text-action text-danger"
                    disabled={busy}
                    onClick={() => void deleteSubject(subject)}
                  >
                    Delete
                  </button>
                </div>
              </div>
              {expanded === subject.id ? (
                <div className="subject-chapters">
                  <p className="eyebrow">Chapters</p>
                  {chapters[subject.id]?.length ? (
                    <ol>
                      {chapters[subject.id].map((chapter) => (
                        <li key={chapter.id}>
                          {chapter.title}
                          {chapter.description ? <small>{chapter.description}</small> : null}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="inline-state">No chapters added.</p>
                  )}
                  <form
                    className="chapter-create-form"
                    onSubmit={(event) => void createChapter(event, subject.id)}
                  >
                    <label className="field-label">
                      New chapter
                      <input
                        value={chapterTitle}
                        onChange={(event) => setChapterTitle(event.target.value)}
                        required
                        minLength={2}
                        maxLength={100}
                      />
                    </label>
                    <button type="submit" className="btn btn-secondary" disabled={busy}>
                      Add chapter
                    </button>
                  </form>
                </div>
              ) : null}
            </article>
          ))
        )}
      </section>
    </div>
  );
}
