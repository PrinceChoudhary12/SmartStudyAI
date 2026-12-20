import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

const preview = `http://127.0.0.1:${process.env.PWA_PREVIEW_PORT ?? '55470'}`;

test('built PWA serves a private-data-free offline shell and reconnects', async ({
  page,
  context,
}) => {
  await page.goto(preview);
  await expect(page.getByRole('heading', { name: 'Study smarter. Achieve more.' })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  const manifest = await (await page.request.get(`${preview}/manifest.webmanifest`)).json();
  expect(manifest).toMatchObject({ name: 'Studora', start_url: '/', display: 'standalone' });
  for (const icon of manifest.icons) {
    const size = await page.evaluate(async (src: string) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, icon.src);
    expect(size).toBe(icon.sizes);
  }

  await page.goto(`${preview}/assistant`);
  await expect(page).toHaveURL(`${preview}/login`);
  const cachePaths = await page.evaluate(async () => {
    await fetch('/api/auth/me');
    await fetch('/api/ready');
    const keys = (await caches.keys()).filter((name) => name.startsWith('smartstudy-public-'));
    return (
      await Promise.all(
        keys.map(async (key) =>
          (await (await caches.open(key)).keys()).map((request) => new URL(request.url).pathname),
        ),
      )
    ).flat();
  });
  expect(cachePaths).toContain('/pwa/offline.html');
  expect(cachePaths.some((path) => path.startsWith('/assets/'))).toBe(true);
  expect(cachePaths.every((path) => /^\/(assets|pwa|brand)\//.test(path))).toBe(true);

  await context.setOffline(true);
  await expect(page.getByRole('status').filter({ hasText: 'You’re offline' })).toBeVisible();
  expect(
    await page.evaluate(() =>
      fetch('/api/auth/me').then(
        () => false,
        () => true,
      ),
    ),
  ).toBe(true);
  await page.goto(`${preview}/assistant`);
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
  await expect(
    page.getByText('using the Study Assistant require internet access.', { exact: false }),
  ).toBeVisible();

  await context.setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(`${preview}/login`);
});

test('a private session and its notes never enter the PWA caches', async ({ page }) => {
  await page.goto(preview);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const request = page.request;
  const credentials = {
    email: `pwa-${randomUUID()}@example.test`,
    password: 'pwa-synthetic-password',
  };
  expect(
    (
      await request.post(`${preview}/api/auth/register`, {
        data: { ...credentials, name: 'PWA Fixture' },
      })
    ).status(),
  ).toBe(201);
  await page.goto(`${preview}/assistant`);
  await expect(page).toHaveURL(`${preview}/setup`);
  expect(
    (
      await request.put(`${preview}/api/profile`, {
        data: {
          educationLevel: 'undergraduate',
          course: 'Synthetic studies',
          academicSystem: 'semester',
          subjectNames: ['PWA fixture subject'],
        },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.post(`${preview}/api/notes`, {
        data: { title: 'PWA private fixture', content: 'Synthetic note body.' },
      })
    ).status(),
  ).toBe(201);

  await page.goto(`${preview}/subjects`);
  await expect(page).toHaveURL(`${preview}/subjects`);
  const state = await page.evaluate(async () => {
    const noteRequest = await fetch('/api/notes');
    const notes = await noteRequest.text();
    const matched = await caches.match('/api/notes');
    return {
      status: noteRequest.status,
      found: notes.includes('PWA private fixture'),
      cached: !!matched,
    };
  });
  expect(state).toEqual({ status: 200, found: true, cached: false });

  expect((await request.post(`${preview}/api/auth/logout`)).status()).toBe(200);
  await page.reload();
  await expect(page).toHaveURL(`${preview}/login`);
  expect((await request.get(`${preview}/api/notes`)).status()).toBe(401);
  expect((await request.post(`${preview}/api/auth/login`, { data: credentials })).status()).toBe(
    200,
  );
  const cleanup = await request.post(`${preview}/api/privacy/delete`, {
    data: { password: credentials.password, confirmation: 'DELETE MY ACCOUNT' },
  });
  expect(cleanup.ok()).toBe(true);
});

test('a new worker waits for explicit approval and keeps one prior asset generation', async ({
  page,
}) => {
  let revise = false;
  const server = createServer((req, res) => {
    void (async () => {
      const upstream = await fetch(preview + req.url);
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'text/plain');
      res.setHeader('Cache-Control', 'no-store');
      if (req.url === '/sw.js' && revise)
        res.end((await upstream.text()).replace(/"version":"[^"]+"/, '"version":"pwa-test-next"'));
      else res.end(Buffer.from(await upstream.arrayBuffer()));
    })().catch(() => {
      res.statusCode = 500;
      res.end();
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  try {
    await page.goto(`http://127.0.0.1:${port}`);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await page.evaluate(() => caches.open('unrelated-cache').then(() => undefined));
    revise = true;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    const button = page.getByRole('button', { name: 'Reload to update' });
    await expect(button).toBeVisible();
    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state))
      .toBe('installed');
    const navigation = page.waitForEvent('framenavigated');
    await button.click();
    await navigation;
    await expect(page.getByRole('heading', { name: 'Study smarter. Achieve more.' })).toBeVisible();
    const keys = await page.evaluate(() => caches.keys());
    expect(keys).toContain('smartstudy-public-pwa-test-next');
    expect(keys.filter((key) => key.startsWith('smartstudy-public-'))).toHaveLength(2);
    expect(keys).toContain('unrelated-cache');
    await expect(button).toHaveCount(0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('the native install prompt is only requested after selecting Install app', async ({
  page,
}) => {
  await page.goto(preview);
  const button = page.getByRole('button', { name: 'Install app' });
  await expect(button).toBeVisible();
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        document.documentElement.dataset.installPrompted = 'yes';
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });
  await expect(page.locator('html')).not.toHaveAttribute('data-install-prompted', 'yes');
  await button.click();
  await expect(page.locator('html')).toHaveAttribute('data-install-prompted', 'yes');
  await expect(button).toHaveCount(0);
});
