import { feedback } from '../lib/feedback';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { academicKinds, academicLabels } from '@smartstudy-ai/shared';
import { academicRequest, errorMessage, formattedWhen } from '../lib/academic';
import type { Inbox, Notice, Preferences } from '../lib/academic';
import { WorkspaceIcon } from '../components/ui/WorkspaceIcon';

const unreadEvent = 'smartstudy-academic-unread';
function signalUnread() {
  window.dispatchEvent(new Event(unreadEvent));
}
export function AcademicBell() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let active = true;
    const load = () =>
      void academicRequest<{ unread: number }>('/academic/notifications/unread')
        .then((data) => {
          if (active) setUnread(data.unread);
        })
        .catch(() => undefined);
    load();
    window.addEventListener(unreadEvent, load);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.removeEventListener(unreadEvent, load);
      window.removeEventListener('focus', load);
    };
  }, []);
  return (
    <Link
      className="btn btn-secondary academic-bell"
      to="/notifications"
      aria-label={`Academic notifications${unread ? `, ${unread} unread` : ''}`}
    >
      <WorkspaceIcon name="bell" />
      {unread > 0 && <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </Link>
  );
}

export function AcademicNotificationsPage() {
  const [params] = useSearchParams();
  const [kind, setKind] = useState('');
  const [zone, setZone] = useState('UTC');
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const highlighted = params.get('reminder');
  const action = params.get('action');
  useEffect(() => {
    let active = true;
    const suffix = kind ? `?kind=${encodeURIComponent(kind)}` : '';
    void Promise.all([
      academicRequest<Inbox>('/academic/notifications' + suffix),
      academicRequest<Preferences>('/academic/preferences'),
    ])
      .then(([data, prefs]) => {
        if (active) {
          setInbox(data);
          setZone(prefs.timeZone);
        }
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [kind, reload]);

  function change(path: string, method: string, body?: unknown) {
    setError('');
    void academicRequest(path, method, body)
      .then(() => {
        setReload((value) => value + 1);
        signalUnread();
      })
      .catch((err) => setError(errorMessage(err)));
  }
  function items(rows: Notice[], delivered: boolean) {
    return rows.length ? (
      <ul className="academic-list">
        {rows.map((row) => (
          <li key={row.id} className={row.id === highlighted ? 'academic-highlight' : ''}>
            <div className="academic-event-details">
              <strong>{row.academicEvent?.title ?? academicLabels[row.kind]}</strong>
              <span>
                {academicLabels[row.kind]} · {formattedWhen(row.scheduledAt, zone)}
                {delivered && (row.readAt ? ' · Read' : ' · Unread')}
              </span>
              {row.academicEvent && (
                <span>Event: {formattedWhen(row.academicEvent.startsAt, zone)}</span>
              )}
            </div>
            <div className="academic-actions">
              {row.eventId && (
                <Link
                  className="btn btn-secondary"
                  to={`/calendar?event=${encodeURIComponent(row.eventId)}`}
                >
                  Open event
                </Link>
              )}
              {delivered && (
                <>
                  <button
                    className="btn btn-secondary"
                    autoFocus={row.id === highlighted && action === 'read'}
                    onClick={() =>
                      change(`/academic/notifications/${row.id}`, 'PATCH', {
                        action: row.readAt ? 'unread' : 'read',
                      })
                    }
                  >
                    {row.readAt ? 'Mark unread' : 'Mark read'}
                  </button>
                  <button
                    className="btn btn-secondary"
                    autoFocus={row.id === highlighted && action === 'snooze'}
                    onClick={() =>
                      change(`/academic/notifications/${row.id}`, 'PATCH', { action: 'snooze' })
                    }
                  >
                    Snooze 15 min
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() =>
                      change(`/academic/notifications/${row.id}`, 'PATCH', { action: 'delete' })
                    }
                  >
                    Delete notification
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    ) : (
      <p className="muted">
        {delivered ? 'No delivered notifications.' : 'No upcoming reminders.'}
      </p>
    );
  }

  return (
    <div className="page-stack product-page academic-page">
      <header className="page-heading">
        <div>
          <h2>Academic notifications</h2>
          <p>{inbox?.unread ?? 0} unread</p>
        </div>
        <Link className="btn btn-secondary" to="/notifications/settings">
          Notification settings
        </Link>
      </header>
      {error && <p role="alert">{error}</p>}
      <section className="academic-panel academic-action-row">
        <label>
          Event category
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All categories</option>
            {academicKinds.map((value) => (
              <option key={value} value={value}>
                {academicLabels[value]}
              </option>
            ))}
          </select>
        </label>
        <button
          className="btn btn-secondary"
          disabled={!inbox?.unread}
          onClick={() => change('/academic/notifications/read-all', 'POST')}
        >
          Mark all read
        </button>
      </section>
      <section className="academic-panel">
        <h3>Upcoming reminders</h3>
        {inbox ? items(inbox.upcoming, false) : <p role="status">Loading…</p>}
      </section>
      <section className="academic-panel">
        <h3>Notification history</h3>
        {inbox && items(inbox.history, true)}
      </section>
    </div>
  );
}

type Device = { id: string; label: string; createdAt: string; current: boolean };
type PushSettings = { publicKey: string | null; devices: Device[] };
const supported = () =>
  'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
const deviceLabel = () =>
  /iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? 'Safari mobile device'
    : /Android/i.test(navigator.userAgent)
      ? 'Android browser'
      : 'Desktop browser';

function applicationKey(base64: string) {
  const value = atob(base64.replace(/-/g, '+').replace(/_/g, '/') + '=');
  return Uint8Array.from(value, (character) => character.charCodeAt(0));
}

export function NotificationSettingsPage() {
  const [prefs, setPrefs] = useState<Preferences>();
  const [push, setPush] = useState<PushSettings>();
  const [quietEnabled, setQuietEnabled] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = () => academicRequest<PushSettings>('/academic/push').then(setPush);
  useEffect(() => {
    void Promise.all([
      academicRequest<Preferences>('/academic/preferences'),
      academicRequest<PushSettings>('/academic/push'),
    ])
      .then(([values, devices]) => {
        setPrefs(values);
        setQuietEnabled(Boolean(values.quietStart && values.quietEnd));
        setPush(devices);
      })
      .catch((err) => setError(errorMessage(err)));
  }, []);

  async function enable() {
    if (!supported() || !push?.publicKey) return;
    if ((await Notification.requestPermission()) !== 'granted')
      throw new Error('Notification permission was not granted. Check browser settings.');
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active)
      throw new Error('The app is still preparing. Reload the page and try again.');
    const old = await registration.pushManager.getSubscription();
    const current = push.devices.some((device) => device.current);
    if (old && !current) await old.unsubscribe();
    const subscription =
      (current && old) ||
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationKey(push.publicKey),
      }));
    const json = subscription.toJSON();
    try {
      await academicRequest('/academic/push', 'POST', {
        endpoint: subscription.endpoint,
        p256dh: json.keys?.p256dh,
        auth: json.keys?.auth,
        label: deviceLabel(),
      });
    } catch (failure) {
      if (!current) await subscription.unsubscribe().catch(() => undefined);
      throw failure;
    }
    await refresh();
    setMessage('Device connected. Enable push delivery in your preferences and save.');
  }
  function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    void action()
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setBusy(false));
  }

  return (
    <div className="page-stack product-page academic-page">
      <header className="page-heading">
        <div>
          <h2>Notification settings</h2>
          <p>Choose when and where reminders reach you.</p>
        </div>
        <Link className="btn btn-secondary" to="/notifications">
          Notification history
        </Link>
      </header>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {prefs && (
        <form
          className="academic-panel academic-form"
          onSubmit={(e) => {
            e.preventDefault();
            const values: Preferences = {
              timeZone: prefs.timeZone,
              preferredTime: prefs.preferredTime,
              quietStart: quietEnabled ? prefs.quietStart || null : null,
              quietEnd: quietEnabled ? prefs.quietEnd || null : null,
              defaultDays: prefs.defaultDays,
              disabledKinds: prefs.disabledKinds,
              enabled: prefs.enabled,
              pushEnabled: prefs.pushEnabled,
              dailyStudy: prefs.dailyStudy,
            };
            run(async () => {
              setPrefs(await academicRequest<Preferences>('/academic/preferences', 'PUT', values));
              setMessage('Preferences saved.');
              feedback('success', 'Notification preferences saved.');
            });
          }}
        >
          <h3>Delivery preferences</h3>
          <label>
            <input
              type="checkbox"
              checked={prefs.enabled}
              onChange={(e) => setPrefs({ ...prefs, enabled: e.target.checked })}
            />{' '}
            Enable academic reminders
          </label>
          <label>
            <input
              type="checkbox"
              checked={prefs.pushEnabled}
              onChange={(e) => setPrefs({ ...prefs, pushEnabled: e.target.checked })}
            />{' '}
            Send reminders to connected devices
          </label>
          <label>
            <input
              type="checkbox"
              checked={prefs.dailyStudy}
              onChange={(e) => setPrefs({ ...prefs, dailyStudy: e.target.checked })}
            />{' '}
            Schedule a daily study reminder
          </label>
          <div className="academic-fields">
            <label>
              Time zone
              <input
                aria-describedby="academic-zone-help"
                name="zone"
                required
                maxLength={64}
                value={prefs.timeZone}
                onChange={(e) => setPrefs({ ...prefs, timeZone: e.target.value })}
              />
            </label>
            <label>
              Preferred reminder time
              <input
                type="time"
                required
                value={prefs.preferredTime}
                onChange={(e) => setPrefs({ ...prefs, preferredTime: e.target.value })}
              />
            </label>
          </div>
          <fieldset>
            <legend>Quiet hours</legend>
            <label>
              <input
                type="checkbox"
                checked={quietEnabled}
                onChange={(event) => setQuietEnabled(event.target.checked)}
              />{' '}
              Use quiet hours
            </label>
            {quietEnabled && (
              <div className="academic-fields">
                {' '}
                <label>
                  Quiet hours start
                  <input
                    type="time"
                    required
                    value={prefs.quietStart ?? ''}
                    onChange={(e) => setPrefs({ ...prefs, quietStart: e.target.value })}
                  />
                </label>
                <label>
                  Quiet hours end
                  <input
                    type="time"
                    required
                    value={prefs.quietEnd ?? ''}
                    onChange={(e) => setPrefs({ ...prefs, quietEnd: e.target.value })}
                  />
                </label>
              </div>
            )}
          </fieldset>
          <p id="academic-zone-help">
            Use a region name such as Asia/Kolkata, Europe/London, or UTC.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              setPrefs({ ...prefs, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
            }
          >
            Use device time zone
          </button>
          <details className="academic-disclosure">
            <summary>Advanced reminder preferences</summary>
            <fieldset>
              <legend>Event categories</legend>
              {academicKinds.map((kind) => (
                <label key={kind}>
                  <input
                    type="checkbox"
                    checked={!prefs.disabledKinds.includes(kind)}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        disabledKinds: e.target.checked
                          ? prefs.disabledKinds.filter((value) => value !== kind)
                          : [...prefs.disabledKinds, kind],
                      })
                    }
                  />{' '}
                  {academicLabels[kind]}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Default reminders for new events</legend>
              {[30, 15, 7, 3, 2, 1, 0].map((days) => (
                <label key={days}>
                  <input
                    type="checkbox"
                    checked={prefs.defaultDays.includes(days)}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        defaultDays: e.target.checked
                          ? [...prefs.defaultDays, days]
                          : prefs.defaultDays.filter((value) => value !== days),
                      })
                    }
                  />{' '}
                  {days ? `${days} day${days === 1 ? '' : 's'} before` : 'Event day'}
                </label>
              ))}
            </fieldset>
          </details>
          <button className="btn btn-primary" disabled={busy}>
            Save notification preferences
          </button>
        </form>
      )}
      <section className="academic-panel">
        <h3>Connected devices</h3>
        <p>
          Push has best-effort timing. Lock-screen notifications use generic text. On iPhone or
          iPad, open Studora from your Home Screen before connecting.
        </p>
        {!push?.publicKey && <p>Device delivery is unavailable on this deployment.</p>}
        {push?.publicKey && !supported() && (
          <p>This browser context does not support push notifications.</p>
        )}
        <div className="academic-actions">
          <button
            className="btn btn-primary"
            disabled={busy || !supported() || !push?.publicKey}
            onClick={() => run(enable)}
          >
            Connect this device
          </button>
          <button
            className="btn btn-secondary"
            disabled={busy || !push?.devices.some((device) => device.current)}
            onClick={() =>
              run(async () => {
                await academicRequest('/academic/push/test', 'POST');
                setMessage(
                  'The push service accepted the test. Check this device for the notification.',
                );
              })
            }
          >
            Send test notification
          </button>
        </div>
        {push?.devices.map((device) => (
          <div key={device.id} className="academic-action-row">
            <span>
              {device.label}
              {device.current && ' · This device'}
            </span>
            <button
              className="btn btn-secondary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await academicRequest(`/academic/push/${device.id}`, 'DELETE');
                  if (device.current && supported()) {
                    const registration = await navigator.serviceWorker.getRegistration();
                    const subscription = await registration?.pushManager.getSubscription();
                    await subscription?.unsubscribe().catch(() => undefined);
                  }
                  await refresh();
                  setMessage('Device disconnected.');
                  feedback('success', 'Device disconnected.');
                })
              }
            >
              Disconnect
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
