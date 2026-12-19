import { dispatchAcademicReminders } from './lib/academicDispatch.js';
import { vapidConfig } from './lib/academicPush.js';
import { prisma } from './lib/prisma.js';

try {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (
    process.env.ACADEMIC_SCHEDULER_ENABLED !== 'true' ||
    !vapidConfig() ||
    !url.hostname.endsWith('.neon.tech') ||
    url.searchParams.get('sslmode') !== 'require' ||
    url.searchParams.get('sslaccept') !== 'strict'
  ) {
    throw new Error('Scheduler configuration is incomplete.');
  }
  const counts = await dispatchAcademicReminders();
  console.log(JSON.stringify({ event: 'academic_reminders_dispatch', ...counts }));
  if (counts.failed) process.exitCode = 1;
} catch {
  console.error(JSON.stringify({ event: 'academic_reminders_dispatch_failed' }));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect().catch(() => undefined);
}
