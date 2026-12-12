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
