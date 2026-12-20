import { dayInZone, localToUtc, shiftDay } from '@smartstudy-ai/shared';
import type { Prisma } from '@prisma/client';
import { periodStart } from './progressPolicy.js';

export async function progressZone(tx: Prisma.TransactionClient, userId: string) {
  const preferences = await tx.notificationPreferences.findUnique({
    where: { userId },
    select: { timeZone: true },
  });
  return preferences?.timeZone ?? 'UTC';
}

export const midnightInZone = (day: string, zone: string) =>
  new Date(localToUtc(`${day}T00:00`, zone, false));

export function progressWindow(period: 'daily' | 'weekly', now: Date, zone: string) {
  const localDay = dayInZone(now.toISOString(), zone);
  // Date-only keys are represented at UTC midnight. Weeks start on Monday in every zone.
  const date = periodStart(period, new Date(localDay));
  const key = date.toISOString().slice(0, 10);
  return {
    key,
    date,
    start: midnightInZone(key, zone),
    end: midnightInZone(shiftDay(key, period === 'daily' ? 1 : 7), zone),
  };
}
