import console from 'node:console';
import process from 'node:process';
import { URL } from 'node:url';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

async function startLocalSmoke() {
  if (
    process.env.AI_PROVIDER !== 'ollama' ||
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.endsWith('_test')
  ) {
    throw new Error('Use AI_PROVIDER=ollama and a dedicated migrated _test database.');
  }
  const { app } = await import('../apps/api/dist/app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

const server = process.argv.includes('--staging') ? null : await startLocalSmoke();
const base = server
  ? `http://127.0.0.1:${server.address().port}/api`
  : 'https://localhost:58443/api';
let cookie;
const post = (path, data, method = 'POST') =>
  globalThis.fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(data),
  });
const get = (path) => globalThis.fetch(base + path, { headers: { Cookie: cookie } });

try {
  const registration = await post('/auth/register', {
    name: 'Synthetic Assistant Smoke',
    email: `assistant-smoke-${randomUUID()}@example.test`,
    password: 'synthetic-student-password',
  });
  assert.equal(registration.status, 201);
  cookie = registration.headers.get('set-cookie').split(';')[0];
  await registration.body.cancel();
  const profile = await post(
    '/profile',
    {
      educationLevel: 'undergraduate',
      course: 'Assistant smoke',
      academicSystem: 'semester',
      subjectNames: ['Mathematics'],
    },
    'PUT',
  );
  assert.equal(profile.status, 200);
  await profile.body.cancel();
  const chat = await post('/assistant/conversations', { title: 'Synthetic Smoke' });
  assert.equal(chat.status, 201);
  const { data } = await chat.json();
  const response = await post(`/assistant/conversations/${data.id}/messages`, {
    requestKey: randomUUID(),
    prompt: 'In one sentence, explain what the denominator of a fraction represents.',
  });
  assert.equal(response.status, 200);
  const packets = (await response.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(packets.at(-1).done, true);
  assert.ok(packets.some((packet) => packet.text));
  const history = await get(`/assistant/conversations/${data.id}`);
  const { data: saved } = await history.json();
  assert.equal(saved.messages.length, 2);
  assert.equal(saved.messages[1].role, 'assistant');
  assert.ok(saved.messages[1].text.length > 15);
  console.log('Live text streaming and durable history passed.');

  for (const [kind, prompt] of [
    ['quiz', 'Make one simple question about what a denominator means.'],
    ['flashcards', 'Make one card about the denominator of a fraction.'],
    ['plan', 'Suggest one 15 minute session for practising fractions.'],
  ]) {
    const result = await post('/assistant/drafts', {
      kind,
      count: 1,
      prompt,
      availableMinutes: 45,
      requestKey: randomUUID(),
    });
    const payload = await result.json();
    assert.equal(
      result.status,
      201,
      `${kind} live response failed: ${payload.message ?? 'unknown error'}`,
    );
    assert.equal(payload.data.content.items.length, 1);
    const confirm = await post(
      `/assistant/drafts/${payload.data.id}/confirm`,
      payload.data.content,
    );
    assert.equal(confirm.status, 200);
    assert.equal((await confirm.json()).data.ids.length, 1);
    console.log(`Live ${kind} output validated and saved after explicit confirmation.`);
  }
  const usage = await get('/assistant/status');
  const { data: usageData } = await usage.json();
  assert.equal(usageData.provider, 'ollama');
  assert.equal(usageData.used, 4);
  console.log(JSON.stringify(usageData));
} finally {
  if (server) {
    server.close();
    await once(server, 'close');
  }
}
