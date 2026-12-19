import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { expect, it } from 'vitest';
import { mountPilotFrontend } from './pilot.js';

it('separates API, SPA navigation and immutable assets in the same origin', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'smartstudy-pilot-'));
  try {
    await mkdir(join(directory, 'assets'));
    await mkdir(join(directory, 'pwa'));
    await writeFile(join(directory, 'sw.js'), 'void 0;');
    await writeFile(join(directory, 'manifest.webmanifest'), '{}');
    await writeFile(join(directory, 'pwa', 'offline.html'), '<main>Offline</main>');
    await writeFile(join(directory, 'index.html'), '<main>Pilot test</main>');
    await writeFile(join(directory, 'assets', 'index-hash.js'), 'void 0;');
    const app = express();
    app.get('/api/live', (_req, res) => res.json({ status: 'ok' }));
    mountPilotFrontend(app, directory);
    const page = await request(app).get('/subjects').set('Accept', 'text/html');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Pilot test');
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect((await request(app).get('/api/live')).body).toEqual({ status: 'ok' });
    expect((await request(app).get('/api/missing')).type).toBe('application/json');
    expect((await request(app).get('/assets/index-hash.js')).headers['cache-control']).toContain(
      'immutable',
    );
    expect((await request(app).get('/assets/missing.js')).status).toBe(404);
    const worker = await request(app).get('/sw.js');
    expect(worker.status).toBe(200);
    expect(worker.type).toMatch(/javascript/);
    expect(worker.headers['cache-control']).toBe('no-store');
    expect((await request(app).get('/manifest.webmanifest')).type).toBe(
      'application/manifest+json',
    );
    expect((await request(app).get('/pwa/offline.html')).text).toContain('Offline');
    expect((await request(app).get('/pwa/missing.png')).status).toBe(404);
    expect((await request(app).get('/.env')).status).toBe(404);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
