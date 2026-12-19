import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { dispatchAcademicReminders } from '../lib/academicDispatch.js';
import { vapidConfig } from '../lib/academicPush.js';
import { event } from '../lib/telemetry.js';

export const academicSchedulerRouter = Router();

academicSchedulerRouter.post(
  '/internal/academic-reminders/dispatch',
  rateLimit({
    windowMs: 60_000,
    limit: 12,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Too many scheduler requests.' },
  }),
  async (req, res) => {
    const secret = process.env.ACADEMIC_SCHEDULER_SECRET;
    if (
      process.env.ACADEMIC_SCHEDULER_ENABLED !== 'true' ||
      !secret ||
      !/^[a-f0-9]{64}$/.test(secret)
    ) {
      return res.status(404).json({ success: false, message: 'Scheduler unavailable.' });
    }
    const supplied = req.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!supplied || !timingSafeEqual(Buffer.from(supplied), Buffer.from(secret))) {
      return res
        .status(401)
        .json({ success: false, message: 'Scheduler authentication required.' });
    }
    if (!vapidConfig()) {
      return res
        .status(503)
        .json({ success: false, message: 'Notification delivery is unavailable.' });
    }
    const counts = await dispatchAcademicReminders();
    event(counts.failed ? 'warn' : 'info', 'academic_reminders_dispatch', {
      requestId: String(res.getHeader('X-Request-Id') ?? ''),
      ...counts,
    });
    return res.status(counts.failed ? 503 : 200).json({ success: !counts.failed, data: counts });
  },
);
