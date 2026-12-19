/* global AbortSignal, console, setTimeout, URL, fetch */
import { neon } from '@neondatabase/serverless';

const dispatchUrl =
  'https://smartstudy-ai-pilot.onrender.com/api/internal/academic-reminders/dispatch';
const neonHostPattern = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.neon\.tech$/i;

export function validateProbeDatabaseUrl(connectionString) {
  if (typeof connectionString !== 'string' || !connectionString) {
    throw new Error('Invalid scheduler database configuration.');
  }
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('Invalid scheduler database configuration.');
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.username ||
    !url.password ||
    !neonHostPattern.test(url.hostname) ||
    (url.port && url.port !== '5432') ||
    url.pathname.length < 2 ||
    url.hash ||
    url.searchParams.get('sslmode') !== 'require'
  ) {
    throw new Error('Invalid scheduler database configuration.');
  }
  return url;
}

async function hasDueWork(connectionString) {
  validateProbeDatabaseUrl(connectionString);
  const sql = neon(connectionString, { fetchOptions: { signal: AbortSignal.timeout(20_000) } });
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
      WHERE enabled AND NOT ('daily_study' = ANY(COALESCE("disabledKinds", '{}')))
        AND "nextDailyAt" <= (now() AT TIME ZONE 'UTC')
    ) AS due`;
  return outcome.due === true;
}

function isColdStartResponse(res) {
  if (res.status === 502 || res.status === 504) return true;
  if (res.status !== 503) return false;
  const contentType = res.headers?.get?.('content-type') ?? '';
  return !contentType.toLowerCase().includes('application/json');
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runScheduledDispatch(
  env,
  probe = hasDueWork,
  request = fetch,
  retryDelayMs = 10_000,
) {
  if (env.ACADEMIC_SCHEDULER_ENABLED !== 'true') return 'paused';
  if (!/^[a-f0-9]{64}$/.test(env.ACADEMIC_SCHEDULER_SECRET ?? '')) {
    throw new Error('Invalid scheduler authentication configuration.');
  }
  if (!(await probe(env.ACADEMIC_PROBE_DATABASE_URL))) return 'idle';

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res;
    try {
      res = await request(dispatchUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.ACADEMIC_SCHEDULER_SECRET}` },
        signal: AbortSignal.timeout(150_000),
        redirect: 'error',
      });
    } catch (error) {
      if (attempt < maxAttempts && error instanceof TypeError) {
        await wait(retryDelayMs);
        continue;
      }
      throw new Error('Dispatch network failure.');
    }
    await res.body?.cancel();
    if (res.ok) return 'processed';
    if (attempt < maxAttempts && isColdStartResponse(res)) {
      await wait(retryDelayMs);
      continue;
    }
    throw new Error(`Dispatch HTTP ${res.status}.`);
  }
  throw new Error('Dispatch failed.');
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
