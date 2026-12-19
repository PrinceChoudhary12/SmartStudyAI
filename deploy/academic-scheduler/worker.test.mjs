import assert from 'node:assert/strict';
import test from 'node:test';
import { runScheduledDispatch, validateProbeDatabaseUrl } from './worker.mjs';

const config = {
  ACADEMIC_SCHEDULER_ENABLED: 'true',
  ACADEMIC_SCHEDULER_SECRET: '1234567890abcdef'.repeat(4),
  ACADEMIC_PROBE_DATABASE_URL:
    'postgresql://probe_role:synthetic-pass@ep-fixture.us-east-1.aws.neon.tech/smartstudy?sslmode=require',
};

test('paused and empty schedules make no Render request', async () => {
  const forbidden = () => assert.fail('No Render request expected');
  assert.equal(await runScheduledDispatch({}, forbidden, forbidden), 'paused');
  assert.equal(await runScheduledDispatch(config, async () => false, forbidden), 'idle');
});

test('invalid scheduler secret fails before probing Neon or waking Render', async () => {
  const forbidden = () => assert.fail('No external request expected');
  for (const secret of ['', 'short', 'A'.repeat(64), 'z'.repeat(64)]) {
    await assert.rejects(
      runScheduledDispatch({ ...config, ACADEMIC_SCHEDULER_SECRET: secret }, forbidden, forbidden),
      /Invalid scheduler authentication configuration/,
    );
  }
});

test('probe database URL validation enforces Neon TLS connection strings', () => {
  assert.equal(
    validateProbeDatabaseUrl(config.ACADEMIC_PROBE_DATABASE_URL).hostname,
    'ep-fixture.us-east-1.aws.neon.tech',
  );
  assert.equal(
    validateProbeDatabaseUrl(
      'postgres://probe:pass@ep-fixture.eu-central-1.aws.neon.tech:5432/db?sslmode=require',
    ).port,
    '5432',
  );
  for (const bad of [
    '',
    'not-a-url',
    'http://probe:pass@ep-fixture.aws.neon.tech/db?sslmode=require',
    'postgresql://probe:pass@example.com/db?sslmode=require',
    'postgresql://probe:pass@.neon.tech/db?sslmode=require',
    'postgresql://probe:pass@ep-fixture.aws.neon.tech/db',
    'postgresql://probe:pass@ep-fixture.aws.neon.tech/db?sslmode=disable',
    'postgresql://probe:pass@ep-fixture.aws.neon.tech:6543/db?sslmode=require',
    'postgresql://ep-fixture.aws.neon.tech/db?sslmode=require',
    'postgresql://probe:pass@ep-fixture.aws.neon.tech/db?sslmode=require#frag',
    'postgresql://probe:pass@ep-fixture.aws.neon.tech/?sslmode=require',
  ]) {
    assert.throws(() => validateProbeDatabaseUrl(bad), /Invalid scheduler database configuration/);
  }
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
  assert.equal(await runScheduledDispatch(config, async () => true, request, 0), 'processed');
  assert.equal(sent, 1);

  let json503Calls = 0;
  await assert.rejects(
    runScheduledDispatch(
      config,
      async () => true,
      async () => {
        json503Calls++;
        return {
          ok: false,
          status: 503,
          headers: new Map([['content-type', 'application/json; charset=utf-8']]),
        };
      },
      0,
    ),
    /HTTP 503/,
  );
  assert.equal(json503Calls, 1);
});

test('retries once on transient Render cold-start errors without exposing secrets', async () => {
  for (const first of [
    { ok: false, status: 502, headers: new Map([['content-type', 'text/html']]) },
    { ok: false, status: 504, headers: new Map() },
    { ok: false, status: 503, headers: new Map([['content-type', 'text/html']]) },
  ]) {
    let calls = 0;
    const outcome = await runScheduledDispatch(
      config,
      async () => true,
      async () => (++calls === 1 ? first : { ok: true }),
      0,
    );
    assert.equal(outcome, 'processed');
    assert.equal(calls, 2);
  }

  let networkCalls = 0;
  assert.equal(
    await runScheduledDispatch(
      config,
      async () => true,
      async () => {
        if (++networkCalls === 1) throw new TypeError('fetch failed');
        return { ok: true };
      },
      0,
    ),
    'processed',
  );
  assert.equal(networkCalls, 2);

  let repeated502 = 0;
  await assert.rejects(
    runScheduledDispatch(
      config,
      async () => true,
      async () => {
        repeated502++;
        return { ok: false, status: 502, headers: new Map() };
      },
      0,
    ),
    (error) => {
      assert.match(error.message, /HTTP 502/);
      assert.ok(!error.message.includes(config.ACADEMIC_SCHEDULER_SECRET));
      assert.ok(!error.message.includes(config.ACADEMIC_PROBE_DATABASE_URL));
      return true;
    },
  );
  assert.equal(repeated502, 2);
});
