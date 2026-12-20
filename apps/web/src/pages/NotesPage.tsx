import { useEffect, useRef, useState } from 'react';
import { academicRequest, errorMessage, formattedWhen } from '../lib/academic';
import type { Preferences, SubjectOption } from '../lib/academic';
import { feedback } from '../lib/feedback';

type Note = {
  id: string;
  title: string;
  content: string;
  subjectId: string | null;
  updatedAt: string;
};
const empty = { title: '', content: '', subjectId: '' };

export function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [zone, setZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [edited, setEdited] = useState<Note>();
  const [draft, setDraft] = useState(empty);
  const [editorOpen, setEditorOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  useEffect(() => {
    let active = true;
    void Promise.all([
      academicRequest<Note[]>('/notes'),
      academicRequest<SubjectOption[]>('/subjects'),
      academicRequest<Preferences>('/academic/preferences'),
    ])
      .then(([rows, options, prefs]) => {
        if (active) {
          setNotes(rows);
          setSubjects(options);
          setZone(prefs.timeZone);
        }
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function mutate<T>(run: () => Promise<T>, applied: (result: T) => void) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      applied(await run());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function open(note?: Note) {
    setEdited(note);
    setDraft(
      note ? { title: note.title, content: note.content, subjectId: note.subjectId ?? '' } : empty,
    );
    setEditorOpen(true);
    setError('');
  }

  return (
    <div className="page-stack product-page academic-page">
      <header className="page-heading">
        <h2>Notes</h2>
        <button
          type="button"
          className="btn btn-primary"
          disabled={editorOpen || busy}
          onClick={() => open()}
        >
          New note
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {editorOpen && (
        <form
          className="academic-panel academic-form"
          onSubmit={(event) => {
            event.preventDefault();
            void mutate(
              () =>
                academicRequest<Note>(
                  edited ? `/notes/${edited.id}` : '/notes',
                  edited ? 'PATCH' : 'POST',
                  {
                    title: draft.title,
                    content: draft.content,
                    subjectId: edited ? undefined : draft.subjectId || undefined,
                  },
                ),
              (note) => {
                setNotes((current) => [note, ...current.filter(({ id }) => id !== note.id)]);
                setEditorOpen(false);
                feedback('success', edited ? 'Changes saved.' : 'Note saved.');
              },
            );
          }}
        >
          <h3>{edited ? 'Edit note' : 'New note'}</h3>
          <label>
            Note title
            <input
              required
              minLength={2}
              maxLength={100}
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          </label>
          <label>
            Subject (optional)
            <select
              disabled={Boolean(edited)}
              value={draft.subjectId}
              onChange={(event) => setDraft({ ...draft, subjectId: event.target.value })}
            >
              {(!edited?.subjectId || !draft.subjectId) && <option value="">No subject</option>}
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Note
            <textarea
              required
              maxLength={20000}
              rows={6}
              value={draft.content}
              onChange={(event) => setDraft({ ...draft, content: event.target.value })}
            />
          </label>
          <div className="academic-actions">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save note'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => setEditorOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {loading ? (
        <p role="status">Loading notes…</p>
      ) : !notes.length ? (
        <p>No notes yet.</p>
      ) : (
        <ul className="academic-panel academic-list">
          {notes.map((note) => (
            <li key={note.id}>
              <h3>{note.title}</h3>
              <p className="academic-notes">{note.content}</p>
              <time dateTime={note.updatedAt}>{formattedWhen(note.updatedAt, zone)}</time>
              <div className="academic-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy || editorOpen}
                  onClick={() => open(note)}
                >
                  Edit note
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy || editorOpen}
                  onClick={() => {
                    if (window.confirm('Delete this note?'))
                      void mutate(
                        () => academicRequest(`/notes/${note.id}`, 'DELETE'),
                        () => {
                          setNotes((current) => current.filter(({ id }) => id !== note.id));
                          feedback('success', 'Note deleted.');
                        },
                      );
                  }}
                >
                  Delete note
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
