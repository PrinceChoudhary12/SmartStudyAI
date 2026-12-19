/* global AbortSignal, console, URL, fetch */
import { neon } from '@neondatabase/serverless';

const dispatchUrl =
  'https://smartstudy-ai-pilot.onrender.com/api/internal/academic-reminders/dispatch';

async function hasDueWork(connectionString) {
  const url = new URL(connectionString);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname.endsWith('.neon.tech') ||
    url.searchParams.get('sslmode') !== 'require'
  ) {
    throw new Error('Invalid scheduler database configuration.');
  }
  const sql = neon(connectionString, { fetchOptions: { signal: AbortSignal.timeout(15_000) } });
  const [outcome] = await sql`
    SELECT EXISTS (
      SELECT 1 FROM "AcademicReminder"
      WHERE state IN ('pending', 'claimed') AND (
        "expiresAt" <= (now() AT TIME ZONE 'UTC') OR
        ("availableAt" <= (now() AT TIME ZONE 'UTC') AND
          (state = 'pending' OR "leaseUntil" <= (now() AT TIME ZONE 'UTC')))
      )
      UNION ALL
      SELECT 1 FROM "NotificationPreferences"
      WHERE enabled AND NOT ('daily_study' = ANY("disabledKinds"))
        AND "nextDailyAt" <= (now() AT TIME ZONE 'UTC')
    ) AS due`;
  return outcome.due === true;
}

export async function runScheduledDispatch(env, probe = hasDueWork, request = fetch) {
  if (env.ACADEMIC_SCHEDULER_ENABLED !== 'true') return 'paused';
  if (!/^[a-f0-9]{64}$/.test(env.ACADEMIC_SCHEDULER_SECRET ?? '')) {
    throw new Error('Invalid scheduler authentication configuration.');
  }
  if (!(await probe(env.ACADEMIC_PROBE_DATABASE_URL))) return 'idle';
  const res = await request(dispatchUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.ACADEMIC_SCHEDULER_SECRET}` },
    signal: AbortSignal.timeout(150_000),
    redirect: 'error',
  });
  await res.body?.cancel();
  if (!res.ok) throw new Error(`Dispatch HTTP ${res.status}.`);
  return 'processed';
}

export default {
  async scheduled(_event, env) {
    try {
      const status = await runScheduledDispatch(env);
      console.log(JSON.stringify({ event: 'academic_cron', status }));
    } catch {
      console.error(JSON.stringify({ event: 'academic_cron_failed' }));
      throw new Error('Academic scheduler failed. Check sanitized Render dispatch logs.');
    }
  },
};
