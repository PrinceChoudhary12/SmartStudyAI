import { describe, expect, it } from 'vitest';
import { levelProgress, periodStart, utcDay } from './progressPolicy.js';
import { analyticsWindow } from './progressAnalytics.js';

describe('level progression', () => {
  it.each([
    [0, 1, 100],
    [99, 1, 1],
    [100, 2, 200],
    [300, 3, 300],
    [1_000_000, 141, 1100],
  ])('places %i XP into level %i', (xp, level, remaining) => {
    expect(levelProgress(xp)).toMatchObject({ level, remaining });
  });
  it.each([-1, 1.5, Infinity, NaN])('rejects invalid XP %s', (xp) => {
    expect(() => levelProgress(xp)).toThrow(RangeError);
  });
});

describe('UTC progress calendar', () => {
  it('splits at UTC midnight across a year boundary', () => {
    expect(utcDay(new Date('2026-01-01T00:29:59+01:00')).toISOString()).toBe(
      '2025-12-31T00:00:00.000Z',
    );
    expect(utcDay(new Date('2026-01-01T00:00:00Z')).toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });
  it('uses Monday periods independently of daylight saving', () => {
    expect(periodStart('weekly', new Date('2026-03-08T20:00:00-04:00')).toISOString()).toBe(
      '2026-03-09T00:00:00.000Z',
    );
    expect(analyticsWindow('7d', new Date('2026-03-09T00:00:00Z')).start?.toISOString()).toBe(
      '2026-03-03T00:00:00.000Z',
    );
  });
});

it('uses the configured calendar day at Indian New Year and across daylight saving', () => {
  expect(analyticsWindow('today', new Date('2026-12-31T18:45:00Z'), 'Asia/Kolkata')).toEqual({
    start: new Date('2026-12-31T18:30:00Z'),
    end: new Date('2027-01-01T18:30:00Z'),
    bucket: 'day',
  });
  const spring = analyticsWindow('today', new Date('2026-03-08T16:00:00Z'), 'America/New_York');
  expect(+spring.end - +spring.start!).toBe(23 * 60 * 60_000);
  const fall = analyticsWindow('today', new Date('2026-11-01T16:00:00Z'), 'America/New_York');
  expect(+fall.end - +fall.start!).toBe(25 * 60 * 60_000);
});

it('uses Monday locally and keeps calendar boundaries across daylight saving', async () => {
  const { progressWindow } = await import('./progressCalendar.js');
  const sunday = progressWindow('weekly', new Date('2027-01-03T18:29:00Z'), 'Asia/Kolkata');
  const monday = progressWindow('weekly', new Date('2027-01-03T18:30:00Z'), 'Asia/Kolkata');
  expect(sunday.key).toBe('2026-12-28');
  expect(monday.key).toBe('2027-01-04');
  expect(sunday.end).toEqual(monday.start);
  expect(progressWindow('daily', new Date('2027-02-28T18:30:00Z'), 'Asia/Kolkata').key).toBe(
    '2027-03-01',
  );
  expect(progressWindow('daily', new Date('2026-12-31T18:30:00Z'), 'UTC').key).toBe('2026-12-31');
  const spring = progressWindow('daily', new Date('2026-03-08T16:00:00Z'), 'America/New_York');
  const fall = progressWindow('daily', new Date('2026-11-01T16:00:00Z'), 'America/New_York');
  expect(+spring.end - +spring.start).toBe(23 * 3_600_000);
  expect(+fall.end - +fall.start).toBe(25 * 3_600_000);
});
