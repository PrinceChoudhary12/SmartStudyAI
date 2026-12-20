import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  academicKinds,
  academicLabels,
  dayInZone,
  examKinds,
  localToUtc,
  revisionDays,
  shiftDay,
} from '@smartstudy-ai/shared';
import { AcademicEventForm } from './AcademicEventForm';
import {
  academicRequest,
  countdown,
  errorMessage,
  formattedWhen,
  nowInZone,
} from '../lib/academic';
import type { AcademicEvent, Preferences, SubjectOption } from '../lib/academic';

function monthStart(day: string, shift = 0) {
  const date = new Date(`${day.slice(0, 7)}-01T12:00Z`);
  date.setUTCMonth(date.getUTCMonth() + shift);
  return date.toISOString().slice(0, 10);
}
function weekStart(day: string) {
  const offset = (new Date(`${day}T12:00Z`).getUTCDay() + 6) % 7;
  return shiftDay(day, -offset);
}
function dateLabel(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(
    new Date(`${day}T12:00Z`),
  );
}
const isExam = (event: AcademicEvent) => examKinds.some((kind) => kind === event.kind);

function RevisionPlan({ event, zone }: { event: AcademicEvent; zone: string }) {
  const [draft, setDraft] = useState<Array<{
    day: string;
    title: string;
    description: string;
  }> | null>(null);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(Boolean(event.revisionSavedAt));
  const [selected, setSelected] = useState(() =>
    event.topics.filter((item) => !item.done).map((item) => item.title),
  );
  const examDay = dayInZone(event.startsAt, zone);
  const today = nowInZone(zone);
  const pending = event.topics.filter((item) => !item.done);
  if (!isExam(event) || event.status === 'completed') return null;
  return (
    <section className="academic-panel">
      <h4>Revision plan</h4>
      <p>
        {pending.length} pending topics. Suggested target:{' '}
        {Math.ceil(
          selected.length / Math.max(1, (Date.parse(examDay) - Date.parse(today)) / 86_400_000),
        )}{' '}
        topics per study day.
      </p>
      <fieldset>
        <legend>Topics to include</legend>
        {pending.map((item, index) => (
          <label key={index}>
            <input
              type="checkbox"
              checked={selected.includes(item.title)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, item.title]
                    : selected.filter((title) => title !== item.title),
                )
              }
            />{' '}
            {item.title}
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={!selected.length || today >= examDay || saved}
        onClick={() => {
          setDraft(
            revisionDays([...new Set(selected)], today, examDay).map((entry) => ({
              day: entry.day,
              title: `Revise ${event.subject?.name ?? event.title}`.slice(0, 150),
              description: entry.topics.join('\n').slice(0, 1000),
            })),
          );
        }}
      >
        Draft revision plan
      </button>
      {draft && (
        <form
          className="academic-form"
          onSubmit={(e) => {
            e.preventDefault();
            setSaving(true);
            void academicRequest(`/academic/events/${event.id}/revision-plan`, 'POST', {
              timeZone: zone,
              tasks: draft,
            })
              .then(() => {
                setSaved(true);
                setDraft(null);
                setFeedback('Revision sessions saved to Study Planner.');
              })
              .catch((error) => setFeedback(errorMessage(error)))
              .finally(() => setSaving(false));
          }}
        >
          {draft.map((row, index) => (
            <fieldset key={index}>
              <legend>Revision session {index + 1}</legend>
              <label>
                Date
                <input
                  type="date"
                  required
                  value={row.day}
                  min={today}
                  max={shiftDay(examDay, -1)}
                  onChange={(e) =>
                    setDraft(
                      draft.map((item, i) =>
                        i === index ? { ...item, day: e.target.value } : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Session title
                <input
                  value={row.title}
                  required
                  maxLength={150}
                  onChange={(e) =>
                    setDraft(
                      draft.map((item, i) =>
                        i === index ? { ...item, title: e.target.value } : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Topics
                <textarea
                  value={row.description}
                  required
                  maxLength={1000}
                  onChange={(e) =>
                    setDraft(
                      draft.map((item, i) =>
                        i === index ? { ...item, description: e.target.value } : item,
                      ),
                    )
                  }
                />
              </label>
            </fieldset>
          ))}
          <div className="academic-actions">
            <button className="btn btn-primary" disabled={saving}>
              Save to Study Planner
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
              Discard draft
            </button>
          </div>
        </form>
      )}
      {feedback && <p role="status">{feedback}</p>}
      {saved && <Link to="/planner">Open Study Planner</Link>}
    </section>
  );
}

export function AcademicCalendarPage({ exams = false }: { exams?: boolean }) {
  const [query, updateQuery] = useSearchParams();
  const [prefs, setPrefs] = useState<Preferences>();
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [events, setEvents] = useState<AcademicEvent[]>([]);
  const [day, setDay] = useState('');
  const [anchor, setAnchor] = useState('');
  const [view, setView] = useState<'month' | 'week' | 'day'>(exams ? 'day' : 'month');
  const [text, setText] = useState('');
  const [category, setCategory] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<AcademicEvent | null>(null);
  const [editing, setEditing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const eventHeading = useRef<HTMLHeadingElement>(null);
  const eventLink = query.get('event');
  const creating = query.get('new') === 'exam' || query.get('new') === 'event';

  useEffect(() => {
    let active = true;
    void Promise.all([
      academicRequest<Preferences>('/academic/preferences'),
      academicRequest<SubjectOption[]>('/subjects'),
    ])
      .then(([data, subjectRows]) => {
        if (!active) return;
        setPrefs(data);
        setSubjects(subjectRows);
        setDay(nowInZone(data.timeZone));
        setAnchor(nowInZone(data.timeZone));
      })
      .catch((err) => {
        if (active) {
          setError(errorMessage(err));
          setLoading(false);
        }
      });
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const gridStart = anchor
    ? view === 'month'
      ? weekStart(monthStart(anchor))
      : view === 'week'
        ? weekStart(anchor)
        : anchor
    : '';
  const gridDays = view === 'month' ? 42 : view === 'week' ? 7 : 1;
  useEffect(() => {
    if (!prefs || !gridStart) return;
    let active = true;
    setLoading(true);
    const from = localToUtc(`${gridStart}T00:00`, prefs.timeZone, false);
    const to = localToUtc(`${shiftDay(gridStart, gridDays)}T00:00`, prefs.timeZone, false);
    const path = exams
      ? '/academic/events?onlyExams=true'
      : `/academic/events?${new URLSearchParams({ from, to })}`;
    void academicRequest<AcademicEvent[]>(path)
      .then((data) => {
        if (active) setEvents(data);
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
  }, [prefs, gridStart, gridDays, exams, revision]);

  useEffect(() => {
    if (!eventLink) return;
    let active = true;
    void academicRequest<AcademicEvent>(`/academic/events/${encodeURIComponent(eventLink)}`)
      .then((data) => {
        if (active) setSelected(data);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [eventLink]);

  const selectedId = selected?.id;
  useEffect(() => {
    if (!selectedId || editing || creating || !eventHeading.current) return;
    eventHeading.current.focus({ preventScroll: true });
    eventHeading.current.scrollIntoView({ block: 'start' });
  }, [selectedId, editing, creating]);

  if (!prefs)
    return (
      <div className="page-stack">
        <h2>{exams ? 'Exam scheduler' : 'Academic calendar'}</h2>
        <p role={error ? 'alert' : 'status'}>{error || 'Loading calendar…'}</p>
      </div>
    );
  const zone = prefs.timeZone;
  const today = nowInZone(zone);
  const filtered = events.filter(
    (event) =>
      (!category || event.kind === category) &&
      (!subjectId || event.subjectId === subjectId) &&
      `${event.title} ${event.subject?.name ?? ''} ${event.location ?? ''}`
        .toLowerCase()
        .includes(text.trim().toLowerCase()),
  );
  const currentDay = filtered.filter((event) => dayInZone(event.startsAt, zone) === day);
  const examGroups = [
    [
      'Today',
      filtered.filter(
        (event) => event.status !== 'completed' && dayInZone(event.startsAt, zone) === today,
      ),
    ],
    [
      'Tomorrow',
      filtered.filter(
        (event) =>
          event.status !== 'completed' && dayInZone(event.startsAt, zone) === shiftDay(today, 1),
      ),
    ],
    [
      'Upcoming',
      filtered.filter(
        (event) =>
          event.status !== 'completed' && dayInZone(event.startsAt, zone) > shiftDay(today, 1),
      ),
    ],
    [
      'Past exams',
      filtered.filter(
        (event) => event.status !== 'completed' && dayInZone(event.startsAt, zone) < today,
      ),
    ],
    ['Completed exams', filtered.filter((event) => event.status === 'completed')],
  ] as const;
  function add() {
    setSelected(null);
    setEditing(true);
    updateQuery({ new: exams ? 'exam' : 'event' });
  }
  function select(event: AcademicEvent) {
    setEditing(false);
    setSelected(event);
    updateQuery({ event: event.id });
  }
  function close() {
    setEditing(false);
    setSelected(null);
    updateQuery({});
  }
  function move(amount: number) {
    const next =
      view === 'month'
        ? monthStart(anchor, amount)
        : shiftDay(anchor, amount * (view === 'week' ? 7 : 1));
    setAnchor(next);
    setDay(next);
  }
  function items(values: AcademicEvent[]) {
    return values.length ? (
      <ul className="academic-list">
        {values.map((event) => (
          <li key={event.id}>
            <button type="button" className="academic-event-button" onClick={() => select(event)}>
              <strong>
                <span
                  className="academic-subject-color"
                  aria-hidden="true"
                  style={{ backgroundColor: event.subject?.color ?? 'var(--primary)' }}
                />
                {event.title}
              </strong>
              <span>
                {formattedWhen(event.startsAt, zone)} · {academicLabels[event.kind]}
                {event.subject && ` · ${event.subject.name}`}
              </span>
              {isExam(event) && event.status !== 'completed' && (
                <span>
                  {countdown(event.startsAt, now)} ·{' '}
                  {event.topics.length
                    ? Math.round(
                        (event.topics.filter((item) => item.done).length / event.topics.length) *
                          100,
                      )
                    : 0}
                  % prepared
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <p className="muted">No matching events.</p>
    );
  }

  return (
    <div className="page-stack product-page academic-page">
      <header className="page-heading">
        <div>
          <h2>{exams ? 'Exam scheduler' : 'Academic calendar'}</h2>
          <p>
            {exams
              ? 'Track upcoming exams and plan revision.'
              : 'Manage your classes, exams, and deadlines.'}
          </p>
        </div>
        <div className="academic-actions">
          <Link className="btn btn-secondary" to={exams ? '/calendar' : '/exams'}>
            {exams ? 'Calendar' : 'Exam scheduler'}
          </Link>
          <button className="btn btn-primary" onClick={add}>
            {exams ? 'Add exam' : 'Add event'}
          </button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {(editing || creating) && (
        <AcademicEventForm
          key={selected?.id ?? 'new'}
          event={selected ?? undefined}
          day={day}
          kind={exams || query.get('new') === 'exam' ? 'exam' : 'personal'}
          prefs={prefs}
          subjects={subjects}
          onClose={close}
          onSaved={(event) => {
            setRevision(revision + 1);
            setDay(dayInZone(event.startsAt, zone));
            setAnchor(dayInZone(event.startsAt, zone));
            select(event);
          }}
        />
      )}
      {selected && !editing && !creating && (
        <article className="academic-panel" aria-label="Selected event">
          <h3 className="academic-event-heading" ref={eventHeading} tabIndex={-1}>
            {selected.title}
          </h3>
          <p>
            {formattedWhen(selected.startsAt, zone)}
            {selected.endsAt && ` – ${formattedWhen(selected.endsAt, zone)}`}
          </p>
          <p>
            {[
              academicLabels[selected.kind],
              selected.examType,
              selected.location,
              selected.subject?.name,
              selected.priority,
              selected.status,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {selected.notes && <p className="academic-notes">{selected.notes}</p>}
          {selected.reminders.length > 0 && (
            <div aria-label="Event reminders">
              <h4>Reminders</h4>
              <ul>
                {selected.reminders.map((reminder) => (
                  <li key={reminder.id}>
                    {formattedWhen(reminder.scheduledAt, zone)} ·{' '}
                    {reminder.state === 'delivered'
                      ? 'In notification history'
                      : reminder.state === 'expired'
                        ? 'Expired'
                        : reminder.state === 'claimed'
                          ? 'Processing'
                          : 'Scheduled'}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {selected.topics.length > 0 && (
            <p>
              {selected.topics.filter((item) => item.done).length} of {selected.topics.length}{' '}
              syllabus topics complete.
            </p>
          )}
          <div className="academic-actions">
            <button className="btn btn-primary" onClick={() => setEditing(true)}>
              Edit event
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                if (!window.confirm('Delete this event and its reminders?')) return;
                void academicRequest(`/academic/events/${selected.id}`, 'DELETE')
                  .then(() => {
                    close();
                    setRevision(revision + 1);
                  })
                  .catch((err) => setError(errorMessage(err)));
              }}
            >
              Delete event
            </button>
            <button className="btn btn-secondary" onClick={close}>
              Close details
            </button>
          </div>
          <RevisionPlan key={selected.id + selected.revision} event={selected} zone={zone} />
        </article>
      )}
      <section className="academic-panel academic-fields" aria-label="Filter academic events">
        <label>
          Search events
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {(exams ? examKinds : academicKinds.filter((item) => item !== 'daily_study')).map(
              (item) => (
                <option key={item} value={item}>
                  {academicLabels[item]}
                </option>
              ),
            )}
          </select>
        </label>
        <label>
          Filter by subject
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </label>
      </section>
      {loading && <p role="status">Loading events…</p>}
      {exams ? (
        examGroups.map(([title, rows]) => (
          <section key={title} className="academic-panel">
            <h3>{title}</h3>
            {items(rows)}
          </section>
        ))
      ) : (
        <>
          <section className="academic-panel" aria-label="Calendar">
            <div className="academic-actions">
              <button
                className="btn btn-secondary"
                aria-label={`Previous ${view}`}
                onClick={() => move(-1)}
              >
                Previous
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  const currentDay = nowInZone(zone);
                  setDay(currentDay);
                  setAnchor(currentDay);
                }}
              >
                Today
              </button>
              <button
                className="btn btn-secondary"
                aria-label={`Next ${view}`}
                onClick={() => move(1)}
              >
                Next
              </button>
              <label>
                Calendar view
                <select
                  value={view}
                  onChange={(e) => {
                    setView(e.target.value as typeof view);
                    setAnchor(day);
                  }}
                >
                  <option value="month">Month</option>
                  <option value="week">Week</option>
                  <option value="day">Day</option>
                </select>
              </label>
            </div>
            <h3>
              {dateLabel(
                anchor,
                view === 'month' ? { month: 'long', year: 'numeric' } : { dateStyle: 'long' },
              )}
            </h3>
            {view !== 'day' && (
              <div className="academic-grid">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => (
                  <span className="academic-weekday" key={label}>
                    {label}
                  </span>
                ))}
                {Array.from({ length: gridDays }, (_, index) => {
                  const value = shiftDay(gridStart, index);
                  const rows = filtered.filter(
                    (event) => dayInZone(event.startsAt, zone) === value,
                  );
                  return (
                    <button
                      type="button"
                      key={value}
                      aria-current={value === today ? 'date' : undefined}
                      aria-pressed={value === day}
                      aria-label={`${dateLabel(value, { dateStyle: 'full' })}, ${rows.length} events`}
                      onClick={() => setDay(value)}
                    >
                      <strong>{Number(value.slice(-2))}</strong>
                      {rows.length > 0 && <span>{rows.length}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          <section className="academic-panel">
            <h3>{dateLabel(day, { dateStyle: 'full' })}</h3>
            {items(currentDay)}
          </section>
          <section className="academic-panel">
            <h3>Upcoming in this view</h3>
            {items(
              filtered
                .filter(
                  (event) => Date.parse(event.startsAt) >= now && event.status !== 'completed',
                )
                .slice(0, 8),
            )}
          </section>
        </>
      )}
    </div>
  );
}
