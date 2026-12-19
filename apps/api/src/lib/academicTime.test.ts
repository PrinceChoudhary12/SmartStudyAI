import { describe, expect, it } from 'vitest';
import {
  localToUtc,
  nextDailyTime,
  quietUntil,
  reminderTime,
  revisionDays,
} from '@smartstudy-ai/shared';
import { pushEndpoint } from './academicPush.js';

describe('academic notification time and transport policy', () => {
  it('uses local calendar days and clocks in Asia/Kolkata', () => {
    const start = localToUtc('2026-12-29T09:00', 'Asia/Kolkata');
    expect(start).toBe('2026-12-29T03:30:00Z');
    expect(reminderTime({ mode: 'days', days: 2, time: '08:00' }, start, 'Asia/Kolkata')).toBe(
      '2026-12-27T02:30:00Z',
    );
    expect(reminderTime({ mode: 'minutes', minutes: 30 }, start, 'Asia/Kolkata')).toBe(
      '2026-12-29T03:00:00Z',
    );
  });

  it('handles quiet hours across midnight and rejects ambiguous entered event times', () => {
    expect(
      quietUntil(new Date('2026-12-27T18:30Z'), 'Asia/Kolkata', '22:00', '07:00')?.toISOString(),
    ).toBe('2026-12-28T01:30:00.000Z');
    expect(quietUntil(new Date('2026-12-27T05:30Z'), 'Asia/Kolkata', '22:00', '07:00')).toBeNull();
    expect(() => localToUtc('2026-03-08T02:30', 'America/New_York')).toThrow(RangeError);
    expect(() => localToUtc('2026-11-01T01:30', 'America/New_York')).toThrow(RangeError);
    expect(
      nextDailyTime(new Date('2026-12-27T02:30Z'), 'Asia/Kolkata', '08:00').toISOString(),
    ).toBe('2026-12-28T02:30:00.000Z');
  });

  it('groups all selected topics before the exam without requesting AI', () => {
    const plan = revisionDays(['One', 'Two', 'Three'], '2026-12-27', '2026-12-29');
    expect(plan.flatMap((row) => row.topics)).toEqual(['One', 'Two', 'Three']);
    expect(plan.map((row) => row.day)).toEqual(['2026-12-27', '2026-12-28']);
    expect(revisionDays(['One'], '2026-12-29', '2026-12-29')).toEqual([]);
  });

  it('accepts only canonical trusted push-provider endpoints', () => {
    expect(pushEndpoint('https://fcm.googleapis.com/fcm/send/fixture')).toBe(true);
    expect(pushEndpoint('https://web.push.apple.com/Qfixture')).toBe(true);
    expect(pushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/fixture')).toBe(true);
    for (const denied of [
      'http://fcm.googleapis.com/fcm/send/fixture',
      'https://127.0.0.1/x',
      'https://fcm.googleapis.com.example.test/fcm/send/fixture',
      'https://fcm.googleapis.com:9000/fcm/send/fixture',
      'https://username@fcm.googleapis.com/fcm/send/fixture',
      'https://fcm.googleapis.com/admin',
    ]) {
      expect(pushEndpoint(denied)).toBe(false);
    }
  });
});
