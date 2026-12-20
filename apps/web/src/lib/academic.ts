import { dayInZone } from '@smartstudy-ai/shared';
import type { AcademicKind, ReminderRule } from '@smartstudy-ai/shared';

const api = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';
export async function academicRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const actualPath =
    path === '/academic/preferences' && method === 'GET'
      ? `${path}?timeZone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`
      : path;
  const res = await fetch(`${api}${actualPath}`, {
    method,
    credentials: 'include',
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const payload = await res.json();
  if (!res.ok || !payload.success)
    throw new Error(payload.message ?? 'The academic workspace could not be reached.');
  return payload.data as T;
}

export type Preferences = {
  timeZone: string;
  preferredTime: string;
  quietStart: string | null;
  quietEnd: string | null;
  defaultDays: number[];
  disabledKinds: AcademicKind[];
  enabled: boolean;
  pushEnabled: boolean;
  dailyStudy: boolean;
};
export type AcademicTopic = { title: string; done: boolean };
export type AcademicEvent = {
  id: string;
  title: string;
  kind: AcademicKind;
  subjectId: string | null;
  subject: { name: string; color: string | null } | null;
  examType: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  notes: string | null;
  topics: AcademicTopic[];
  revision: number;
  revisionSavedAt: string | null;
  status: 'planned' | 'preparing' | 'ready' | 'completed';
  priority: 'low' | 'normal' | 'high';
  reminders: Array<{ id: string; rule: ReminderRule | null; scheduledAt: string; state: string }>;
};
export type SubjectOption = { id: string; name: string };
export type Notice = {
  id: string;
  kind: AcademicKind;
  eventId: string | null;
  scheduledAt: string;
  deliveredAt: string | null;
  readAt: string | null;
  academicEvent: { title: string; startsAt: string } | null;
};
export type Inbox = { unread: number; upcoming: Notice[]; history: Notice[] };

export const nowInZone = (zone: string) => dayInZone(new Date().toISOString(), zone);
export const formattedWhen = (instant: string, zone: string) =>
  new Intl.DateTimeFormat(
    zone === 'Asia/Kolkata' || zone === 'Asia/Calcutta' ? 'en-IN' : undefined,
    {
      timeZone: zone,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    },
  ).format(new Date(instant));
export function countdown(instant: string, now: number) {
  const minutes = Math.max(0, Math.floor((Date.parse(instant) - now) / 60_000));
  return Date.parse(instant) <= now
    ? 'Started'
    : `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h ${minutes % 60}m`;
}
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Try again shortly.';
