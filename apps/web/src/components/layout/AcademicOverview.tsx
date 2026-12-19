import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dayInZone, examKinds } from '@smartstudy-ai/shared';
import { academicRequest, countdown, formattedWhen, nowInZone } from '../../lib/academic';
import type { AcademicEvent, Inbox, Preferences } from '../../lib/academic';

export function AcademicOverview() {
  const [data, setData] = useState<{ events: AcademicEvent[]; inbox: Inbox; zone: string }>();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let active = true;
    void Promise.all([
      academicRequest<AcademicEvent[]>('/academic/events?upcoming=true'),
      academicRequest<Inbox>('/academic/notifications'),
      academicRequest<Preferences>('/academic/preferences'),
    ])
      .then(([events, inbox, prefs]) => {
        if (active) setData({ events, inbox, zone: prefs.timeZone });
      })
      .catch(() => undefined);
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);
  const next = data?.events.find((event) => examKinds.some((kind) => kind === event.kind));
  const today = data?.events.filter(
    (event) => dayInZone(event.startsAt, data.zone) === nowInZone(data.zone),
  );
  const deadlines = data?.events.filter(
    (event) => event.kind === 'assignment' || event.kind === 'project',
  );
  return (
    <section className="academic-panel academic-overview" aria-label="Academic schedule">
      <div className="academic-action-row">
        <h3>Academic schedule</h3>
        <Link className="btn btn-secondary" to="/calendar?new=exam">
          Quick add exam
        </Link>
      </div>
      {data && (
        <div className="academic-fields">
          <div>
            <strong>Next exam</strong>
            {next ? (
              <p>
                <Link to={`/exams?event=${next.id}`}>{next.title}</Link> ·{' '}
                {countdown(next.startsAt, now)}
              </p>
            ) : (
              <p>No exam scheduled.</p>
            )}
          </div>
          <div>
            <strong>Today’s schedule</strong>
            {today?.length ? (
              today.slice(0, 2).map((entry) => (
                <p key={entry.id}>
                  <Link to={`/calendar?event=${entry.id}`}>{entry.title}</Link>
                </p>
              ))
            ) : (
              <p>No more events today.</p>
            )}
          </div>
          <div>
            <strong>Upcoming deadlines</strong>
            {deadlines?.length ? (
              deadlines.slice(0, 2).map((entry) => (
                <p key={entry.id}>
                  <Link to={`/calendar?event=${entry.id}`}>{entry.title}</Link>
                </p>
              ))
            ) : (
              <p>No upcoming deadlines.</p>
            )}
          </div>
          <div>
            <strong>Upcoming reminders</strong>
            {data.inbox.upcoming[0] ? (
              <p>
                <Link to="/notifications">
                  {data.inbox.upcoming[0].academicEvent?.title ?? 'Study reminder'}
                </Link>{' '}
                · {formattedWhen(data.inbox.upcoming[0].scheduledAt, data.zone)}
              </p>
            ) : (
              <p>No upcoming reminders.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
