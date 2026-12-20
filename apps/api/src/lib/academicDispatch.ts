import { randomUUID } from 'node:crypto';
import { dayInZone, nextDailyTime, quietUntil } from '@smartstudy-ai/shared';
import { prisma } from './prisma.js';
import { sendAcademicPush } from './academicPush.js';

type Sender = typeof sendAcademicPush;
const maxAttempts = 3;
const leaseMs = 3 * 60_000;

async function scheduleDaily(now: Date) {
  const due = await prisma.notificationPreferences.findMany({
    where: {
      enabled: true,
      nextDailyAt: { lte: now },
      NOT: { disabledKinds: { has: 'daily_study' } },
    },
    orderBy: { nextDailyAt: 'asc' },
    take: 50,
  });
  for (const row of due) {
    const at = row.nextDailyAt!;
    const expiresAt = new Date(+at + 12 * 60 * 60_000);
    const key = `study-${row.userId}-${dayInZone(at.toISOString(), row.timeZone)}`;
    await prisma.$transaction(async (tx) => {
      const advanced = await tx.notificationPreferences.updateMany({
        where: { userId: row.userId, nextDailyAt: at },
        data: { nextDailyAt: nextDailyTime(now, row.timeZone, row.preferredTime) },
      });
      if (advanced.count && expiresAt > now) {
        await tx.academicReminder.upsert({
          where: { dailyKey: key },
          update: {},
          create: {
            dailyKey: key,
            userId: row.userId,
            kind: 'daily_study',
            scheduledAt: at,
            availableAt: at,
            expiresAt,
          },
        });
      }
    });
  }
}

async function claim(now: Date, max: number) {
  const token = randomUUID();
  const lease = new Date(+now + leaseMs);
  const jobs = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH due AS (
      SELECT id FROM "AcademicReminder"
      WHERE "availableAt" <= ${now} AND "expiresAt" > ${now} AND attempts < ${maxAttempts}
        AND (state = 'pending' OR (state = 'claimed' AND "leaseUntil" <= ${now}))
      ORDER BY "availableAt", id LIMIT ${max}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "AcademicReminder" reminder
    SET state = 'claimed', "claimToken" = ${token}, "leaseUntil" = ${lease},
        attempts = reminder.attempts + 1
    FROM due WHERE reminder.id = due.id RETURNING reminder.id`;
  return { token, jobs };
}

async function runJob(
  id: string,
  token: string,
  now: Date,
  send: Sender,
  countPush: (outcome: string) => void,
) {
  const where = { id, claimToken: token, state: 'claimed' as const };
  const job = await prisma.academicReminder.findFirst({
    where,
    include: {
      academicEvent: { select: { status: true } },
      user: {
        select: {
          operatorAccount: { select: { restrictedAt: true } },
          notificationPreferences: true,
        },
      },
    },
  });
  if (!job) return 'cancelled';
  const preferences = job.user.notificationPreferences;

  if (
    job.user.operatorAccount?.restrictedAt ||
    preferences?.enabled === false ||
    preferences?.disabledKinds.includes(job.kind) ||
    job.academicEvent?.status === 'completed'
  ) {
    await prisma.academicReminder.updateMany({
      where,
      data: { state: 'expired', claimToken: null, leaseUntil: null },
    });
    return 'expired';
  }
  const quiet =
    preferences &&
    quietUntil(now, preferences.timeZone, preferences.quietStart, preferences.quietEnd);
  if (quiet) {
    await prisma.academicReminder.updateMany({
      where,
      data: {
        state: quiet >= job.expiresAt ? 'expired' : 'pending',
        availableAt: quiet,
        claimToken: null,
        leaseUntil: null,
        attempts: { decrement: 1 },
      },
    });
    return 'quiet';
  }

  let retry = false;
  if (preferences?.pushEnabled) {
    const devices = await prisma.pushDevice.findMany({
      where: { userId: job.userId },
      take: 5,
      select: { id: true, sessionVersion: true },
    });
    if (!devices.length) countPush('pushNoDevices');
    const terminal = await prisma.pushDelivery.findMany({
      where: { reminderId: id, outcome: { in: ['accepted', 'rejected'] } },
      select: { deviceId: true },
    });
    const finished = new Set(terminal.map((attempt) => attempt.deviceId));
    await Promise.all(
      devices
        .filter((device) => !finished.has(device.id))
        .map(async (listed) => {
          const device = await prisma.pushDevice.findFirst({
            where: {
              id: listed.id,
              userId: job.userId,
              user: {
                sessionVersion: listed.sessionVersion,
                OR: [{ operatorAccount: null }, { operatorAccount: { restrictedAt: null } }],
                notificationPreferences: {
                  enabled: true,
                  pushEnabled: true,
                  NOT: { disabledKinds: { has: job.kind } },
                },
                academicReminders: { some: { ...where, expiresAt: { gt: now } } },
              },
            },
          });
          if (!device) {
            countPush('pushIneligible');
            return;
          }
          // A coupled insert records the attempt only while its job and device still exist.
          const attemptId = randomUUID();
          const inserted = await prisma.$executeRaw`
        INSERT INTO "PushDelivery" (id, "reminderId", "deviceId", attempt, outcome)
        SELECT ${attemptId}, reminder.id, device.id, ${job.attempts}, 'sending'
        FROM "AcademicReminder" reminder
        JOIN "PushDevice" device ON device.id = ${device.id} AND device."userId" = reminder."userId"
        WHERE reminder.id = ${id} AND reminder."claimToken" = ${token}
        ON CONFLICT ("reminderId", "deviceId", attempt) DO NOTHING`;
          if (!inserted) {
            countPush('pushAttemptSkipped');
            return;
          }
          countPush('pushAttempted');
          let outcome: Awaited<ReturnType<Sender>>;
          try {
            outcome = await send(
              device,
              { reminderId: id },
              Math.min(3600, Math.max(0, Math.floor((+job.expiresAt - +now) / 1000))),
            );
          } catch {
            outcome = 'temporary';
          }
          const outcomeCounts = {
            accepted: 'pushAccepted',
            rejected: 'pushRejected',
            temporary: 'pushTemporaryFailure',
            gone: 'pushSubscriptionGone',
          } as const;
          countPush(outcomeCounts[outcome]);
          if (outcome === 'temporary') retry = true;
          if (outcome === 'gone')
            await prisma.pushDevice.deleteMany({ where: { id: device.id, userId: job.userId } });
          else
            await prisma.pushDelivery.updateMany({ where: { id: attemptId }, data: { outcome } });
        }),
    );
  } else {
    countPush('pushDisabled');
  }

  const next = new Date(+now + job.attempts * 5 * 60_000);
  const scheduledRetry = retry && job.attempts < maxAttempts && next < job.expiresAt;
  await prisma.academicReminder.updateMany({
    where,
    data: {
      state: scheduledRetry ? 'pending' : 'delivered',
      availableAt: next,
      ...(scheduledRetry ? {} : { deliveredAt: now }),
      claimToken: null,
      leaseUntil: null,
    },
  });
  return scheduledRetry ? 'retry' : 'delivered';
}

export async function dispatchAcademicReminders(now = new Date(), send: Sender = sendAcademicPush) {
  const resolution = await prisma.academicReminder.updateMany({
    where: {
      state: { in: ['pending', 'claimed'] },
      OR: [
        { expiresAt: { lte: now } },
        { state: 'pending', attempts: { gte: maxAttempts } },
        { attempts: { gte: maxAttempts }, leaseUntil: { lte: now } },
      ],
    },
    data: { state: 'expired', claimToken: null, leaseUntil: null },
  });
  await scheduleDaily(now);
  const { token, jobs } = await claim(now, 20);
  const counts: Record<string, number> = {
    claimed: jobs.length,
    expired: resolution.count,
    failed: 0,
    pushAttempted: 0,
    pushAccepted: 0,
  };
  const countPush = (outcome: string) => {
    counts[outcome] = (counts[outcome] ?? 0) + 1;
  };
  for (let offset = 0; offset < jobs.length; offset += 4) {
    const batch = await Promise.allSettled(
      jobs.slice(offset, offset + 4).map(({ id }) => runJob(id, token, now, send, countPush)),
    );
    for (const result of batch) {
      const outcome = result.status === 'fulfilled' ? result.value : 'failed';
      counts[outcome] = (counts[outcome] ?? 0) + 1;
    }
  }
  return counts;
}
