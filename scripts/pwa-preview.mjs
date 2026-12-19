import { createRequire } from 'node:module';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const rawDatabase = process.env.DATABASE_URL;
const database = rawDatabase ? new URL(rawDatabase) : null;
if (
  !database ||
  !['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) ||
  !database.pathname.endsWith('_test')
) {
  throw new Error('PWA preview requires a local PostgreSQL database with a name ending in _test.');
}

const port = Number(process.env.PWA_PREVIEW_PORT ?? 55470);
const origin = `http://127.0.0.1:${port}`;
Object.assign(process.env, {
  NODE_ENV: 'test',
  APP_ENV: 'test',
  DEPLOYMENT_MODE: 'standard',
  WEB_ORIGIN: origin,
  CORS_ORIGIN: origin,
  AI_PROVIDER: 'disabled',
  COMMUNITY_ENABLED: 'false',
});

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const express = require('express');
const { app } = await import('../apps/api/dist/app.js');
const { mountPilotFrontend } = await import('../apps/api/dist/routes/pilot.js');

const preview = express();
preview.disable('x-powered-by');
preview.use(app);
mountPilotFrontend(preview, fileURLToPath(new URL('../apps/web/dist/', import.meta.url)));
preview.listen(port, '127.0.0.1', () => console.log(`SmartStudy AI PWA preview at ${origin}`));
