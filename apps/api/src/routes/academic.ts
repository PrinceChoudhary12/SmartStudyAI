import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  academicKinds,
  dayInZone,
  examKinds,
  localToUtc,
  nextDailyTime,
  reminderTime,
} from '@smartstudy-ai/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { lockProgress } from '../lib/progress.js';
import { requireCondition } from '../lib/community/policy.js';
import { requireAuth, requireOnboarded } from '../middleware/auth.js';
import { academicRoute } from './academicHttp.js';

export const academicRouter = Router();
academicRouter.use('/academic', requireAuth, requireOnboarded);
academicRouter.use(
  '/academic',
  rateLimit({
    windowMs: 60_000,
    limit: 100,
    keyGenerator: (req) => req.user!.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Too many calendar requests. Try again shortly.' },
  }),
);

const instant = z.iso.datetime({ offset: true });
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const zone = z
  .string()
  .max(64)
  .refine((value) => {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  });
const kinds = z.enum(academicKinds);
const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const rule = z.discriminatedUnion('mode', [
  z
    .object({ mode: z.literal('days'), days: z.number().int().min(0).max(30), time: clock })
    .strict(),
  z.object({ mode: z.literal('minutes'), minutes: z.number().int().min(0).max(43_200) }).strict(),
  z.object({ mode: z.literal('custom'), at: instant }).strict(),
]);
const payload = z
  .object({
    title: z.string().trim().min(2).max(150),
    kind: kinds.exclude(['daily_study']),
    subjectId: identifier.nullable(),
    examType: z.string().trim().max(60).nullable(),
    startsAt: instant,
    endsAt: instant.nullable(),
    location: z.string().trim().max(150).nullable(),
    notes: z.string().trim().max(2000).nullable(),
    topics: z
      .array(z.object({ title: z.string().trim().min(1).max(140), done: z.boolean() }).strict())
      .max(40),
    status: z.enum(['planned', 'preparing', 'ready', 'completed']),
    priority: z.enum(['low', 'normal', 'high']),
    reminders: z.array(rule).max(12),
    timeZone: zone,
  })
  .strict();
const eventDetails = {
  subject: { select: { name: true, color: true } },
  reminders: {
    select: { id: true, rule: true, scheduledAt: true, state: true },
    orderBy: { scheduledAt: 'asc' },
  },
} satisfies Prisma.AcademicEventInclude;

async function checkSubject(userId: string, subjectId: string | null) {
  if (subjectId)
    requireCondition(
      await prisma.subject.count({ where: { id: subjectId, userId } }),
      404,
      'Subject not found.',
    );
}

function eventData({
  title,
  kind,
  subjectId,
  examType,
  startsAt,
  endsAt,
  location,
  notes,
  topics,
  status,
  priority,
}: z.infer<typeof payload>) {
  requireCondition(
    !endsAt || Date.parse(endsAt) > Date.parse(startsAt),
    400,
    'End must be after start.',
  );
  return {
    title,
    kind,
    subjectId,
    examType,
    startsAt: new Date(startsAt),
    endsAt: endsAt ? new Date(endsAt) : null,
    location,
    notes,
    topics,
    status,
    priority,
  };
}

function reminderRows(body: z.infer<typeof payload>, userId: string) {
  const startsAt = new Date(body.startsAt);
  const now = new Date();
  const seen = new Set<number>();
  return body.reminders.flatMap((entry) => {
    const scheduledAt = new Date(reminderTime(entry, body.startsAt, body.timeZone));
    requireCondition(scheduledAt <= startsAt, 400, 'Reminders must occur by the event start.');
    if (body.status === 'completed') return [];
    requireCondition(
      scheduledAt > now,
      400,
      'A reminder is in the past. Choose a later time or remove it.',
    );
    if (seen.has(+scheduledAt)) return [];
    seen.add(+scheduledAt);
    const expiresAt = new Date(Math.min(+startsAt + 30 * 60_000, +scheduledAt + 24 * 60 * 60_000));
    return [
      { userId, kind: body.kind, rule: entry, scheduledAt, availableAt: scheduledAt, expiresAt },
    ];
  });
}

academicRouter.get(
  '/academic/events',
  academicRoute(async (req, _res, userId) => {
    const { from, to, upcoming, onlyExams } = z
      .object({
        from: instant.optional(),
        to: instant.optional(),
        upcoming: z.enum(['true']).optional(),
        onlyExams: z.enum(['true']).optional(),
      })
      .strict()
      .parse(req.query);
    requireCondition(!from || !to || Date.parse(from) < Date.parse(to), 400, 'Invalid date range.');
    const startsAt = upcoming
      ? { gte: new Date() }
      : {
          gte: from ? new Date(from) : undefined,
          lt: to ? new Date(to) : undefined,
        };
    return prisma.academicEvent.findMany({
      where: {
        userId,
        startsAt,
        ...(upcoming && { status: { not: 'completed' } }),
        ...(onlyExams && { kind: { in: [...examKinds] } }),
      },
      include: eventDetails,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: upcoming ? 20 : 500,
    });
  }),
);

academicRouter.get(
  '/academic/events/:id',
  academicRoute(async (req, _res, userId) => {
    const event = await prisma.academicEvent.findFirst({
      where: { id: identifier.parse(req.params.id), userId },
      include: eventDetails,
    });
    requireCondition(event, 404, 'Event not found.');
    return event;
  }),
);

academicRouter.post(
  '/academic/events',
  academicRoute(async (req, res, userId) => {
    const body = payload.parse(req.body);
    await checkSubject(userId, body.subjectId);
    const fields = eventData(body);
    const reminders = reminderRows(body, userId);
    const result = await prisma.academicEvent.create({
      data: {
        ...fields,
        userId,
        reminders: { create: reminders },
      },
      include: eventDetails,
    });
    res.status(201);
    return result;
  }),
);

academicRouter.put(
  '/academic/events/:id',
  academicRoute(async (req, _res, userId) => {
    const { revision, ...body } = payload
      .extend({ revision: z.number().int().nonnegative() })
      .parse(req.body);
    const id = identifier.parse(req.params.id);
    await checkSubject(userId, body.subjectId);
    const fields = eventData(body);
    const next = reminderRows(body, userId);
    return prisma.$transaction(async (tx) => {
      const previous = await tx.academicEvent.findFirst({ where: { id, userId } });
      requireCondition(previous, 404, 'Event not found.');
      const updated = await tx.academicEvent.updateMany({
        where: { id, userId, revision },
        data: {
          ...fields,
          revision: { increment: 1 },
        },
      });
      requireCondition(updated.count, 409, 'This event changed. Refresh before saving.');
      const current = await tx.academicReminder.findMany({
        where: { eventId: id, userId },
        select: { id: true, kind: true, scheduledAt: true, state: true },
      });
      const keep = new Set(next.map((reminder) => +reminder.scheduledAt));
      const obsolete = current.filter(
        (entry) =>
          ['pending', 'claimed'].includes(entry.state) &&
          (!keep.has(+entry.scheduledAt) ||
            previous.startsAt.getTime() !== fields.startsAt.getTime() ||
            entry.kind !== body.kind),
      );
      if (obsolete.length)
        await tx.academicReminder.deleteMany({
          where: {
            eventId: id,
            userId,
            id: { in: obsolete.map((entry) => entry.id) },
            state: { in: ['pending', 'claimed'] },
          },
        });
      const replaced = new Set(obsolete.map((entry) => entry.id));
      const existing = new Set(
        current.filter((entry) => !replaced.has(entry.id)).map((entry) => +entry.scheduledAt),
      );
      const newRows = next.filter((entry) => !existing.has(+entry.scheduledAt));
      if (newRows.length)
        await tx.academicReminder.createMany({
          data: newRows.map((entry) => ({ ...entry, eventId: id })),
        });
      return tx.academicEvent.findUniqueOrThrow({ where: { id }, include: eventDetails });
    });
  }),
);

academicRouter.delete(
  '/academic/events/:id',
  academicRoute(async (req, _res, userId) => {
    const deleted = await prisma.academicEvent.deleteMany({
      where: { id: identifier.parse(req.params.id), userId },
    });
    requireCondition(deleted.count, 404, 'Event not found.');
    return null;
  }),
);

const settings = z
  .object({
    timeZone: zone,
    preferredTime: clock,
    quietStart: clock.nullable(),
    quietEnd: clock.nullable(),
    defaultDays: z.array(z.number().int().min(0).max(30)).max(8),
    disabledKinds: z.array(kinds).max(academicKinds.length),
    enabled: z.boolean(),
    pushEnabled: z.boolean(),
    dailyStudy: z.boolean(),
  })
  .strict();
const defaults = {
  timeZone: 'UTC',
  preferredTime: '08:00',
  quietStart: null,
  quietEnd: null,
  defaultDays: [1],
  disabledKinds: [],
  enabled: true,
  pushEnabled: false,
  dailyStudy: false,
};

academicRouter.get(
  '/academic/preferences',
  academicRoute(async (req, _res, userId) => {
    const row = await prisma.notificationPreferences.findUnique({ where: { userId } });
    const browserZone = zone.safeParse(req.query.timeZone);
    return row
      ? { ...row, dailyStudy: Boolean(row.nextDailyAt) }
      : { ...defaults, timeZone: browserZone.success ? browserZone.data : defaults.timeZone };
  }),
);
academicRouter.put(
  '/academic/preferences',
  academicRoute(async (req, _res, userId) => {
    const { dailyStudy, ...values } = settings.parse(req.body);
    requireCondition(
      Boolean(values.quietStart) === Boolean(values.quietEnd),
      400,
      'Set both quiet hour times.',
    );
    const valuesToSave = {
      ...values,
      defaultDays: [...new Set(values.defaultDays)],
      disabledKinds: [...new Set(values.disabledKinds)],
      nextDailyAt: dailyStudy
        ? nextDailyTime(new Date(), values.timeZone, values.preferredTime)
        : null,
    };
    const row = await prisma.$transaction(async (tx) => {
      await lockProgress(tx, userId);
      return tx.notificationPreferences.upsert({
        where: { userId },
        create: { userId, ...valuesToSave },
        update: valuesToSave,
      });
    });
    return { ...row, dailyStudy };
  }),
);

const inboxFields = {
  id: true,
  kind: true,
  eventId: true,
  state: true,
  scheduledAt: true,
  deliveredAt: true,
  readAt: true,
  academicEvent: { select: { title: true, startsAt: true } },
} satisfies Prisma.AcademicReminderSelect;
academicRouter.get(
  '/academic/notifications',
  academicRoute(async (req, _res, userId) => {
    const filter = z.object({ kind: kinds.optional() }).strict().parse(req.query);
    const [unread, upcoming, history] = await Promise.all([
      prisma.academicReminder.count({
        where: { userId, state: 'delivered', readAt: null, dismissedAt: null },
      }),
      prisma.academicReminder.findMany({
        where: {
          userId,
          state: { in: ['pending', 'claimed'] },
          expiresAt: { gt: new Date() },
          ...filter,
        },
        orderBy: { scheduledAt: 'asc' },
        select: inboxFields,
        take: 50,
      }),
      prisma.academicReminder.findMany({
        where: {
          userId,
          state: 'delivered',
          dismissedAt: null,
          ...filter,
        },
        orderBy: { deliveredAt: 'desc' },
        select: inboxFields,
        take: 100,
      }),
    ]);
    return { unread, upcoming, history };
  }),
);
academicRouter.get(
  '/academic/notifications/unread',
  academicRoute(async (_req, _res, userId) => ({
    unread: await prisma.academicReminder.count({
      where: { userId, state: 'delivered', readAt: null, dismissedAt: null },
    }),
  })),
);
academicRouter.post(
  '/academic/notifications/read-all',
  academicRoute(async (_req, _res, userId) => {
    await prisma.academicReminder.updateMany({
      where: { userId, state: 'delivered', readAt: null },
      data: { readAt: new Date() },
    });
    return null;
  }),
);
academicRouter.patch(
  '/academic/notifications/:id',
  academicRoute(async (req, _res, userId) => {
    const { action } = z
      .object({ action: z.enum(['read', 'unread', 'delete', 'snooze']) })
      .strict()
      .parse(req.body);
    const id = identifier.parse(req.params.id);
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      const item = await tx.academicReminder.findFirst({
        where: { id, userId, state: 'delivered', dismissedAt: null },
      });
      requireCondition(item, 404, 'Notification not found.');
      if (action === 'snooze') {
        const scheduledAt = new Date(+now + 15 * 60_000);
        requireCondition(
          scheduledAt < item.expiresAt,
          409,
          'This reminder expires before the snooze ends.',
        );
        const key = `snooze-${id}`;
        await tx.academicReminder.upsert({
          where: { dailyKey: key },
          update: {},
          create: {
            userId,
            eventId: item.eventId,
            kind: item.kind,
            dailyKey: key,
            availableAt: scheduledAt,
            scheduledAt,
            expiresAt: item.expiresAt,
          },
        });
      }
      await tx.academicReminder.updateMany({
        where: { id, userId },
        data:
          action === 'delete'
            ? { dismissedAt: now }
            : action === 'unread'
              ? { readAt: null }
              : { readAt: now },
      });
      return null;
    });
  }),
);

academicRouter.post(
  '/academic/events/:id/revision-plan',
  academicRoute(async (req, res, userId) => {
    const id = identifier.parse(req.params.id);
    const { timeZone, tasks } = z
      .object({
        timeZone: zone,
        tasks: z
          .array(
            z
              .object({
                day: z.iso.date(),
                title: z.string().trim().min(2).max(150),
                description: z.string().trim().min(1).max(1000),
              })
              .strict(),
          )
          .min(1)
          .max(40),
      })
      .strict()
      .parse(req.body);
    return prisma.$transaction(async (tx) => {
      const event = await tx.academicEvent.findFirst({
        where: { id, userId, kind: { in: [...examKinds] } },
      });
      requireCondition(event && event.status !== 'completed', 404, 'Upcoming exam not found.');
      const examDay = dayInZone(event.startsAt.toISOString(), timeZone);
      const today = dayInZone(new Date().toISOString(), timeZone);
      requireCondition(
        tasks.every((task) => task.day >= today && task.day < examDay),
        400,
        'Pick revision days before the exam.',
      );
      const saved = await tx.academicEvent.updateMany({
        where: { id, userId, revision: event.revision, revisionSavedAt: null },
        data: { revisionSavedAt: new Date(), revision: { increment: 1 } },
      });
      requireCondition(
        saved.count,
        409,
        'A revision plan already exists or the exam changed. Review your Study Planner.',
      );
      await tx.plannerTask.createMany({
        data: tasks.map((task) => ({
          userId,
          subjectId: event.subjectId,
          title: task.title,
          description: task.description,
          dueAt: new Date(localToUtc(`${task.day}T18:00`, timeZone, false)),
        })),
      });
      res.status(201);
      return { count: tasks.length };
    });
  }),
);
