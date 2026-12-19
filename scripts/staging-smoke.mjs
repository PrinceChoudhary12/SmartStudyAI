import assert from 'node:assert/strict';
import console from 'node:console';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { performance } from 'node:perf_hooks';

const root = 'https://localhost:58443';
const api = `${root}/api`;
const cap = { p95Ms: 300, maxErrorRate: 0 };
let cookie = '';
async function send(path, method = 'GET', body, session = cookie) {
  return globalThis.fetch(api + path, {
    method,
    headers: {
      ...(session && { Cookie: session }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    ...(body && { body: JSON.stringify(body) }),
    signal: globalThis.AbortSignal.timeout(8000),
  });
}

const ready = await send('/ready');
assert.equal(ready.status, 200);
assert.equal((await ready.json()).status, 'ready');
const rejected = await globalThis.fetch(`${api}/auth/logout`, {
  method: 'POST',
  headers: { Origin: 'https://other.example', 'X-Forwarded-For': '192.0.2.1' },
});
assert.equal(rejected.status, 403);
await rejected.body.cancel();
const document = await globalThis.fetch(root);
assert.equal(document.status, 200);
assert.match(document.headers.get('content-security-policy'), /frame-ancestors 'none'/);
const html = await document.text();
const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(asset);
const client = await globalThis.fetch(root + asset);
assert.equal(client.status, 200);
assert.ok((await client.text()).length > 1000);
const password = 'synthetic-staging-password';
const email = `staging-${randomUUID()}@example.test`;
const created = await send('/auth/register', 'POST', {
  name: 'Synthetic Staging Account',
  email,
  password,
});
assert.equal(created.status, 201);
assert.match(created.headers.get('set-cookie'), /Secure/i);
assert.match(created.headers.get('set-cookie'), /HttpOnly/i);
cookie = created.headers.get('set-cookie').split(';')[0];
const identity = (await created.json()).data;
const early = await send('/admin/overview');
assert.equal(early.status, 403);
await early.body.cancel();

const onboarding = await send('/profile', 'PUT', {
  educationLevel: 'undergraduate',
  course: 'Mathematics',
  academicSystem: 'semester',
  subjectNames: ['Vectors'],
});
assert.equal(onboarding.status, 200);
await onboarding.body.cancel();
const profile = await send('/community/profile');
assert.equal(profile.status, 200);
assert.equal((await profile.json()).data.enabled, false);
const note = await send('/notes', 'POST', {
  title: 'Vector notes',
  content: 'Synthetic vector study notes for recovery.',
});
assert.equal(note.status, 201);
const savedNote = (await note.json()).data;
const notes = await send('/notes');
assert.ok((await notes.json()).data.some((row) => row.id === savedNote.id));
const me = await send('/auth/me');
assert.equal((await me.json()).data.id, identity.id);
const logout = await send('/auth/logout', 'POST');
assert.equal(logout.status, 200);
await logout.body.cancel();
const signedIn = await send('/auth/login', 'POST', { email, password }, '');
assert.equal(signedIn.status, 200);
cookie = signedIn.headers.get('set-cookie').split(';')[0];
await signedIn.body.cancel();
console.log(
  JSON.stringify({
    staging: 'https://localhost:58443',
    status: 'passed',
    syntheticUserId: identity.id,
  }),
);

if (process.argv.includes('--load')) {
  const paths = ['/auth/me', '/subjects', '/notes', '/planner/tasks', '/quizzes'];
  for (const concurrency of [1, 5, 15]) {
    const timings = [];
    let errors = 0;
    const started = performance.now();
    await Promise.all(
      Array.from({ length: concurrency }, async (_, worker) => {
        for (let i = 0; i < 20; i++) {
          const before = performance.now();
          try {
            const response = await send(paths[(worker + i) % paths.length]);
            if (!response.ok) errors++;
            await response.arrayBuffer();
          } catch {
            errors++;
          }
          timings.push(performance.now() - before);
        }
      }),
    );
    const seconds = (performance.now() - started) / 1000;
    timings.sort((a, b) => a - b);
    const pct = (p) => Math.round(timings[Math.ceil(p * timings.length) - 1]);
    const result = {
      concurrency,
      requests: timings.length,
      rps: Math.round(timings.length / seconds),
      p50Ms: pct(0.5),
      p95Ms: pct(0.95),
      p99Ms: pct(0.99),
      errors,
    };
    console.log(JSON.stringify(result));
    assert.ok(
      result.p95Ms <= cap.p95Ms && errors / timings.length <= cap.maxErrorRate,
      'Staging benchmark threshold exceeded',
    );
  }
}
