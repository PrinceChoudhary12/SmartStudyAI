import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';

const bucketLimits = [10, 25, 50, 100, 250, 500, 1000, 3000];
const counters = {
  requests: 0,
  serverErrors: 0,
  clientErrors: 0,
  latencyMs: 0,
  latencyBuckets: bucketLimits.map(() => 0),
  slow: 0,
};

export function operationalMetrics() {
  const memory = process.memoryUsage();
  return {
    ...counters,
    bucketLimits,
    uptimeSeconds: Math.floor(process.uptime()),
    residentBytes: memory.rss,
    heapUsedBytes: memory.heapUsed,
  };
}

export function event(
  level: 'info' | 'warn',
  name: string,
  fields: Record<string, string | number | boolean> = {},
) {
  if (env.LOG_LEVEL === 'silent' || (env.LOG_LEVEL === 'warn' && level === 'info')) return;
  const line = JSON.stringify({ at: new Date().toISOString(), level, event: name, ...fields });
  if (level === 'warn') console.warn(line);
  else console.info(line);
}

export const instrument: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  const started = performance.now();
  res.locals.requestStartedAt = started;
  res.set('X-Request-Id', requestId);
  res.once('finish', () => {
    const durationMs = Math.round(performance.now() - started);
    const bucket = bucketLimits.findIndex((limit) => durationMs <= limit);
    counters.requests++;
    counters.latencyMs += durationMs;
    if (bucket < 0) counters.slow++;
    else counters.latencyBuckets[bucket]++;
    if (res.statusCode >= 500) counters.serverErrors++;
    else if (res.statusCode >= 400) counters.clientErrors++;
    // Paths, query strings, IPs and account identifiers are deliberately excluded.
    event(res.statusCode >= 500 ? 'warn' : 'info', 'http_request', {
      requestId,
      method: req.method,
      status: res.statusCode,
      durationMs,
    });
  });
  next();
};
