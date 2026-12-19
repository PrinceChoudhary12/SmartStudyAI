import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { getCookieOptions } from '../lib/auth.js';
import { pushEndpoint, sendAcademicPush, vapidConfig } from '../lib/academicPush.js';
import { requireCondition } from '../lib/community/policy.js';
import { requireAuth, requireOnboarded } from '../middleware/auth.js';
import { academicRoute } from './academicHttp.js';

export const academicDeviceCookie = 'smartstudy_push_device';
export const academicDevicesRouter = Router();
const base = '/academic/push';
const cookieOptions = () => {
  const { httpOnly, secure, sameSite, path } = getCookieOptions();
  return { httpOnly, secure, sameSite, path };
};
academicDevicesRouter.use(base, requireAuth, requireOnboarded);
academicDevicesRouter.get(
  base,
  academicRoute(async (req, _res, userId) => {
    const rows = await prisma.pushDevice.findMany({
      where: { userId },
      select: { id: true, label: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      publicKey: vapidConfig()?.publicKey ?? null,
      devices: rows.map((row) => ({
        ...row,
        current: row.id === req.cookies?.[academicDeviceCookie],
      })),
    };
  }),
);
academicDevicesRouter.post(
  base,
  academicRoute(async (req, res, userId) => {
    requireCondition(vapidConfig(), 503, 'Push delivery is not configured.');
    const values = z
      .object({
        endpoint: z.string().max(2048).refine(pushEndpoint),
        p256dh: z.string().regex(/^[\w-]{87}$/),
        auth: z.string().regex(/^[\w-]{22}$/),
        label: z.string().trim().min(1).max(80),
      })
      .strict()
      .parse(req.body);
    const device = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const account = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { sessionVersion: true },
      });
      const previous = await tx.pushDevice.findUnique({
        where: { endpoint: values.endpoint },
        select: { id: true, userId: true },
      });
      requireCondition(
        !previous || previous.userId === userId,
        409,
        'Reset notifications on this browser before connecting it.',
      );
      if (previous)
        return tx.pushDevice.update({
          where: { id: previous.id, userId },
          data: { ...values, sessionVersion: account.sessionVersion },
          select: { id: true },
        });
      requireCondition(
        (await tx.pushDevice.count({ where: { userId } })) < 5,
        409,
        'Disconnect a device before adding another.',
      );
      return tx.pushDevice.create({
        data: { ...values, userId, sessionVersion: account.sessionVersion },
        select: { id: true },
      });
    });
    res.cookie(academicDeviceCookie, device.id, {
      ...cookieOptions(),
      maxAge: 365 * 24 * 60 * 60_000,
    });
    return device;
  }),
);
academicDevicesRouter.delete(
  `${base}/:id`,
  academicRoute(async (req, res, userId) => {
    const id = z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,100}$/)
      .parse(req.params.id);
    await prisma.pushDevice.deleteMany({ where: { id, userId } });
    if (req.cookies?.[academicDeviceCookie] === id)
      res.clearCookie(academicDeviceCookie, cookieOptions());
    return null;
  }),
);
academicDevicesRouter.post(
  `${base}/test`,
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 2,
    keyGenerator: (req) => req.user!.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Wait before sending another test notification.' },
  }),
  academicRoute(async (req, _res, userId) => {
    requireCondition(vapidConfig(), 503, 'Push delivery is not configured.');
    const id = req.cookies?.[academicDeviceCookie];
    requireCondition(id, 404, 'Connect this browser before sending a test.');
    const device = await prisma.pushDevice.findFirst({
      where: { id, userId },
      include: { user: { select: { sessionVersion: true } } },
    });
    requireCondition(
      device && device.sessionVersion === device.user.sessionVersion,
      404,
      'Connect this browser before sending a test.',
    );
    const outcome = await sendAcademicPush(device, { test: true }, 120);
    if (outcome === 'gone') await prisma.pushDevice.deleteMany({ where: { id, userId } });
    requireCondition(
      outcome === 'accepted',
      503,
      'The push service did not accept this test. Check this device and try later.',
    );
    return { accepted: true };
  }),
);
