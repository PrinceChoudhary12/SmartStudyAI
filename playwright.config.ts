import { defineConfig } from '@playwright/test';

const web = 'http://127.0.0.1:55469';
const api = 'http://127.0.0.1:55468';
const previewPort = process.env.PWA_PREVIEW_PORT ?? '55470';

if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error('Browser tests require DATABASE_URL for a dedicated database ending in _test.');
}

export default defineConfig({
  testDir: './tests/browser',
  timeout: 90_000,
  use: {
    baseURL: web,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chromium',
    actionTimeout: 8000,
    reducedMotion: 'reduce',
  },
  webServer: [
    {
      command: 'node scripts/pwa-preview.mjs',
      url: `http://127.0.0.1:${previewPort}/api/ready`,
      env: { PWA_PREVIEW_PORT: previewPort },
    },
    {
      command: `node --input-type=module -e 'import { app } from "./apps/api/dist/app.js"; app.listen(55468, "127.0.0.1");'`,
      url: `${api}/api/health`,
      env: { NODE_ENV: 'test', AI_PROVIDER: 'test', WEB_ORIGIN: web, CORS_ORIGIN: web },
    },
    {
      command: 'pnpm --dir apps/web exec vite --host 127.0.0.1 --port 55469 --strictPort',
      url: web,
      env: { VITE_API_BASE_URL: `${api}/api` },
    },
  ],
});
