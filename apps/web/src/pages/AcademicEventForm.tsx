import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  academicKinds,
  academicLabels,
  examKinds,
  localInput,
  localToUtc,
  reminderTime,
} from '@smartstudy-ai/shared';
import type { AcademicKind, ReminderRule } from '@smartstudy-ai/shared';
import { academicRequest, errorMessage, formattedWhen } from '../lib/academic';
import { feedback } from '../lib/feedback';
import type { AcademicEvent, Preferences, SubjectOption } from '../lib/academic';

const dayOptions = [30, 15, 7, 3, 2, 1, 0];
const minuteOptions = [0, 5, 10, 15, 30, 60, 180];
const statuses = {
  planned: 'Planned',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Completed',
};

export function AcademicEventForm({
  event,
  kind,
  day,
  prefs,
  subjects,
  onSaved,
  onClose,
}: {
  event?: AcademicEvent;
  kind: AcademicKind;
  day: string;
  prefs: Preferences;
  subjects: SubjectOption[];
  onSaved: (event: AcademicEvent) => void;
  onClose: () => void;
}) {
  const nextSlot = localInput(
    new Date(Math.ceil((Date.now() + 15 * 60_000) / (15 * 60_000)) * 15 * 60_000).toISOString(),
    prefs.timeZone,
  );
  const today = localInput(new Date().toISOString(), prefs.timeZone).slice(0, 10);
  const initialStart = event
    ? localInput(event.startsAt, prefs.timeZone)
    : day === today
      ? nextSlot
      : `${day}T09:00`;
  const [rules, setRules] = useState<ReminderRule[]>(() =>
    event
      ? event.reminders
          .filter((row) => row.rule && ['pending', 'claimed'].includes(row.state))
          .map((row) => row.rule!)
      : prefs.defaultDays
          .map((days): ReminderRule => ({ mode: 'days', days, time: prefs.preferredTime }))
          .filter((rule) => {
            const start = localToUtc(initialStart, prefs.timeZone, false);
            const scheduled = Date.parse(reminderTime(rule, start, prefs.timeZone));
            return scheduled > Date.now() && scheduled <= Date.parse(start);
          }),
  );
  const [topics, setTopics] = useState(event?.topics ?? []);
  const [topic, setTopic] = useState('');
  const [ruleChoice, setRuleChoice] = useState('m30');
  const [reminderClock, setReminderClock] = useState(prefs.preferredTime);
  const [custom, setCustom] = useState('');
  const [starts, setStarts] = useState(initialStart);
  const [category, setCategory] = useState(event?.kind ?? kind);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const isExam = examKinds.some((item) => item === category);

  function checkReminder(entry: ReminderRule, start: string) {
    const scheduled = Date.parse(reminderTime(entry, start, prefs.timeZone));
    if (scheduled <= Date.now())
      throw new Error('That reminder is in the past. Pick a future time.');
    if (scheduled > Date.parse(start)) throw new Error('Choose a reminder at or before the event.');
    return scheduled;
  }

  function addRule() {
    try {
      const entry: ReminderRule =
        ruleChoice === 'custom'
          ? { mode: 'custom', at: localToUtc(custom, prefs.timeZone) }
          : ruleChoice[0] === 'd'
            ? { mode: 'days', days: Number(ruleChoice.slice(1)), time: reminderClock }
            : { mode: 'minutes', minutes: Number(ruleChoice.slice(1)) };
      const start = localToUtc(starts, prefs.timeZone);
      const scheduled = checkReminder(entry, start);
      if (
        rules.some((item) => Date.parse(reminderTime(item, start, prefs.timeZone)) === scheduled)
      ) {
        setError('That reminder is already selected.');
        return;
      }
      if (rules.length >= 12) return;
      setRules([...rules, entry]);
      setError('');
    } catch (failure) {
      setError(
        failure instanceof RangeError
          ? 'Choose a valid reminder date and time.'
          : errorMessage(failure),
      );
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    const data = new FormData(e.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const optional = (name: string) => value(name) || null;
    try {
      const startsAt = localToUtc(starts, prefs.timeZone);
      if (value('status') !== 'completed') rules.forEach((rule) => checkReminder(rule, startsAt));
      const saved = await academicRequest<AcademicEvent>(
        event ? `/academic/events/${event.id}` : '/academic/events',
        event ? 'PUT' : 'POST',
        {
          ...(event ? { revision: event.revision } : {}),
          title: value('title'),
          kind: category,
          subjectId: optional('subjectId'),
          examType: isExam ? optional('examType') : null,
          startsAt,
          endsAt: value('ends') ? localToUtc(value('ends'), prefs.timeZone) : null,
          location: optional('location'),
          notes: optional('notes'),
          topics: isExam ? topics : [],
          status: value('status') || event?.status || 'planned',
          priority: value('priority'),
          reminders: rules,
          timeZone: prefs.timeZone,
        },
      );
      feedback('success', event ? 'Event updated.' : isExam ? 'Exam scheduled.' : 'Event saved.');
      onSaved(saved);
    } catch (failure) {
      setError(
        failure instanceof RangeError
          ? 'Choose a valid local time outside the daylight-saving transition.'
          : errorMessage(failure),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="academic-panel academic-form" onSubmit={submit}>
      <h3>{event ? 'Edit academic event' : 'Add academic event'}</h3>
      <p>Times are shown in {prefs.timeZone}.</p>
      <div className="academic-fields">
        <label>
          Event name
          <input name="title" defaultValue={event?.title} required maxLength={150} minLength={2} />
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value as AcademicKind)}>
            {academicKinds
              .filter((item) => item !== 'daily_study')
              .map((item) => (
                <option key={item} value={item}>
                  {academicLabels[item]}
                </option>
              ))}
          </select>
        </label>
        <label>
          Start date and time
          <input
            type="datetime-local"
            value={starts}
            onChange={(e) => setStarts(e.target.value)}
            required
          />
        </label>
      </div>
      <fieldset>
        <legend>Reminders</legend>
        <p>Choose a time. Delivery checks run every 15 minutes and may be delayed.</p>
        {rules.map((entry, index) => {
          let description: string;
          try {
            description = formattedWhen(
              reminderTime(entry, localToUtc(starts, prefs.timeZone), prefs.timeZone),
              prefs.timeZone,
            );
          } catch {
            description = 'Choose a valid event date to preview this reminder.';
          }
          return (
            <div className="academic-action-row" key={index}>
              <span>{description}</span>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={`Remove reminder ${index + 1}`}
                onClick={() => setRules(rules.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
          );
        })}
        <div className="academic-fields">
          <label>
            Reminder preset
            <select value={ruleChoice} onChange={(e) => setRuleChoice(e.target.value)}>
              {minuteOptions.map((minutes) => (
                <option key={minutes} value={`m${minutes}`}>
                  {minutes === 0
                    ? 'At event time'
                    : minutes >= 60
                      ? `${minutes / 60} hour${minutes === 60 ? '' : 's'} before`
                      : `${minutes} minutes before`}
                </option>
              ))}
              <option value="custom">Custom date and time</option>
              <optgroup label="Academic day-based reminders">
                {dayOptions.map((days) => (
                  <option key={days} value={`d${days}`}>
                    {days ? `${days} day${days === 1 ? '' : 's'} before` : 'On the event day'}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          {ruleChoice.startsWith('d') && (
            <label>
              Reminder time
              <input
                type="time"
                value={reminderClock}
                onChange={(e) => setReminderClock(e.target.value)}
              />
            </label>
          )}
          {ruleChoice === 'custom' && (
            <label>
              Custom reminder date and time
              <input
                type="datetime-local"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
            </label>
          )}
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={addRule}
          disabled={
            rules.length >= 12 ||
            (ruleChoice === 'custom' && !custom) ||
            (ruleChoice.startsWith('d') && !reminderClock)
          }
        >
          Add reminder
        </button>
      </fieldset>
      <details className="academic-disclosure">
        <summary>Optional event details</summary>
        <div className="academic-fields">
          <label>
            Subject
            <select name="subjectId" defaultValue={event?.subjectId ?? ''}>
              <option value="">No subject</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>
          {isExam && (
            <label>
              Exam type
              <input
                name="examType"
                defaultValue={event?.examType ?? ''}
                maxLength={60}
                placeholder="e.g. Midterm"
              />
            </label>
          )}
          <label>
            End date and time
            <input
              type="datetime-local"
              name="ends"
              defaultValue={event?.endsAt ? localInput(event.endsAt, prefs.timeZone) : ''}
            />
          </label>
          <label>
            Location
            <input name="location" defaultValue={event?.location ?? ''} maxLength={150} />
          </label>
          <label>
            Priority
            <select name="priority" defaultValue={event?.priority ?? 'normal'}>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </label>
          {isExam && (
            <label>
              Preparation status
              <select name="status" defaultValue={event?.status ?? 'planned'}>
                {Object.entries(statuses).map(([key, text]) => (
                  <option key={key} value={key}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label>
          Preparation notes
          <textarea name="notes" defaultValue={event?.notes ?? ''} rows={3} maxLength={2000} />
        </label>
        {isExam && (
          <fieldset>
            <legend>Syllabus topics</legend>
            {topics.map((item, index) => (
              <div className="academic-action-row" key={index}>
                <label>
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={(e) =>
                      setTopics(
                        topics.map((entry, i) =>
                          i === index ? { ...entry, done: e.target.checked } : entry,
                        ),
                      )
                    }
                  />{' '}
                  {item.title}
                </label>
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-label={`Remove topic ${item.title}`}
                  onClick={() => setTopics(topics.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </div>
            ))}
            <label>
              New topic
              <input value={topic} maxLength={140} onChange={(e) => setTopic(e.target.value)} />
            </label>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!topic.trim() || topics.length >= 40}
              onClick={() => {
                setTopics([...topics, { title: topic.trim(), done: false }]);
                setTopic('');
              }}
            >
              Add topic
            </button>
          </fieldset>
        )}
      </details>
      {error && <p role="alert">{error}</p>}
      <div className="academic-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving event…' : 'Save event'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
