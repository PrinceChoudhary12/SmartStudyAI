import { Router } from 'express';
import { env } from '../config/env.js';
import { aiConfig } from '../lib/ai/provider.js';
import { prisma } from '../lib/prisma.js';
import { event } from '../lib/telemetry.js';

export const healthRouter = Router();
let draining = false;

export function startDraining() {
  draining = true;
}

let probe: Promise<boolean> | undefined;
let database = { ok: false, checkedAt: 0 };

export async function databaseReady() {
  if (Date.now() - database.checkedAt < 1000) return database.ok;
  probe ??= prisma.$queryRaw`SELECT 1`
    .then(
      () => {
        database = { ok: true, checkedAt: Date.now() };
        return true;
      },
      () => {
        database = { ok: false, checkedAt: Date.now() };
        event('warn', 'database_probe_failed');
        return false;
      },
    )
    .finally(() => {
      probe = undefined;
    });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      probe,
      new Promise<false>((resolve) => {
        timeout = setTimeout(() => resolve(false), 1500);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

healthRouter.get('/health', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({
    appName: env.APP_NAME,
    status: 'ok',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});
healthRouter.get('/live', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ status: 'ok' });
});
healthRouter.get('/ready', async (_req, res) => {
  const ready = !draining && (await databaseReady());
  res
    .set('Cache-Control', 'no-store')
    .status(ready ? 200 : 503)
    .json({ status: ready ? 'ready' : 'unavailable' });
});

healthRouter.get('/inference-health', async (_req, res) => {
  if (aiConfig.AI_PROVIDER !== 'ollama') return res.json({ status: 'disabled' });
  try {
    const response = await fetch('http://127.0.0.1:11434/api/tags', {
      redirect: 'error',
      signal: AbortSignal.timeout(1000),
    });
    if (!response.ok) throw new Error('Service unavailable');
    const payload = (await response.json()) as { models?: { name: string }[] };
    if (payload.models?.some((model) => model.name === aiConfig.AI_MODEL))
      return res.json({ status: 'ready' });
  } catch {
    event('warn', 'inference_probe_failed');
  }
  return res.status(503).json({ status: 'unavailable' });
});
