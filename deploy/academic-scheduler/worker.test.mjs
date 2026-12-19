import assert from 'node:assert/strict';
import test from 'node:test';
import { runScheduledDispatch } from './worker.mjs';

const config = {
  ACADEMIC_SCHEDULER_ENABLED: 'true',
  ACADEMIC_SCHEDULER_SECRET: '1234567890abcdef'.repeat(4),
  ACADEMIC_PROBE_DATABASE_URL: 'synthetic',
};

test('paused and empty schedules make no Render request', async () => {
  const forbidden = () => assert.fail('No Render request expected');
  assert.equal(await runScheduledDispatch({}, forbidden, forbidden), 'paused');
  assert.equal(await runScheduledDispatch(config, async () => false, forbidden), 'idle');
});

test('a due tick sends one authenticated, content-free POST and rejects dispatch errors', async () => {
  let sent = 0;
  const request = async (url, options) => {
    sent++;
    assert.equal(
      url,
      'https://smartstudy-ai-pilot.onrender.com/api/internal/academic-reminders/dispatch',
    );
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, `Bearer ${config.ACADEMIC_SCHEDULER_SECRET}`);
    assert.equal(options.redirect, 'error');
    assert.equal(options.body, undefined);
    return { ok: true };
  };
  assert.equal(await runScheduledDispatch(config, async () => true, request), 'processed');
  assert.equal(sent, 1);
  await assert.rejects(
    runScheduledDispatch(
      config,
      async () => true,
      async () => ({ ok: false, status: 503 }),
    ),
    /HTTP 503/,
  );
});
