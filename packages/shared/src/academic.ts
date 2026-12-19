import { Temporal } from '@js-temporal/polyfill';

export const academicKinds = [
  'exam',
  'assignment',
  'practical',
  'viva',
  'class',
  'study_session',
  'project',
  'personal',
  'goal',
  'daily_study',
] as const;
export type AcademicKind = (typeof academicKinds)[number];

export const academicLabels: Record<AcademicKind, string> = {
  exam: 'Exam',
  assignment: 'Assignment',
  practical: 'Practical exam',
  viva: 'Viva',
  class: 'Class',
  study_session: 'Study session',
  project: 'Project submission',
  personal: 'Personal academic event',
  goal: 'Goal',
  daily_study: 'Daily study',
};
export const examKinds = ['exam', 'practical', 'viva'] as const;
export type ReminderRule =
  | { mode: 'days'; days: number; time: string }
  | { mode: 'minutes'; minutes: number }
  | { mode: 'custom'; at: string };

export function dayInZone(instant: string, zone: string) {
  return Temporal.Instant.from(instant).toZonedDateTimeISO(zone).toPlainDate().toString();
}

export function localInput(instant: string, zone: string) {
  return Temporal.Instant.from(instant)
    .toZonedDateTimeISO(zone)
    .toPlainDateTime()
    .toString({ smallestUnit: 'minute' });
}

export function shiftDay(day: string, amount: number) {
  return Temporal.PlainDate.from(day).add({ days: amount }).toString();
}

export function localToUtc(local: string, zone: string, rejectAmbiguity = true) {
  return Temporal.PlainDateTime.from(local)
    .toZonedDateTime(zone, { disambiguation: rejectAmbiguity ? 'reject' : 'compatible' })
    .toInstant()
    .toString();
}

export function reminderTime(rule: ReminderRule, startsAt: string, zone: string) {
  if (rule.mode === 'custom') return Temporal.Instant.from(rule.at).toString();
  if (rule.mode === 'minutes')
    return Temporal.Instant.from(startsAt).subtract({ minutes: rule.minutes }).toString();
  return localToUtc(`${shiftDay(dayInZone(startsAt, zone), -rule.days)}T${rule.time}`, zone, false);
}

export function nextDailyTime(after: Date, zone: string, time: string) {
  const day = dayInZone(after.toISOString(), zone);
  const candidate = new Date(localToUtc(`${day}T${time}`, zone, false));
  return candidate > after
    ? candidate
    : new Date(localToUtc(`${shiftDay(day, 1)}T${time}`, zone, false));
}

export function quietUntil(now: Date, zone: string, start: string | null, end: string | null) {
  if (!start || !end || start === end) return null;
  const [day, clock] = localInput(now.toISOString(), zone).split('T');
  const overnight = start > end;
  if (overnight ? clock < start && clock >= end : clock < start || clock >= end) return null;
  return new Date(
    localToUtc(`${overnight && clock >= start ? shiftDay(day, 1) : day}T${end}`, zone, false),
  );
}

export function revisionDays(topics: string[], firstDay: string, examDay: string) {
  const days = Math.max(
    0,
    Math.min(topics.length, Temporal.PlainDate.from(firstDay).until(examDay).days),
  );
  if (!days) return [];
  return Array.from({ length: days }, (_, index) => ({
    day: shiftDay(firstDay, index),
    topics: topics.slice(
      Math.floor((index * topics.length) / days),
      Math.floor(((index + 1) * topics.length) / days),
    ),
  }));
}
