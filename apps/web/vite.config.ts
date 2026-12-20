import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function serviceWorker(): Plugin {
  return {
    name: 'smartstudy-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((file) => /^assets\/[\w-]+\.(?:js|css|woff2?)$/.test(file))
        .sort();
      const publicFiles = [
        'pwa/offline.html',
        'pwa/offline.js',
        'pwa/icon-192.png',
        'pwa/icon-512.png',
        'pwa/maskable-192.png',
        'pwa/maskable-512.png',
        'pwa/apple-touch.png',
        'brand/studora-mark.svg',
      ];
      const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
      const hash = createHash('sha256').update(worker).update(JSON.stringify(assets));
      for (const file of publicFiles) {
        hash.update(readFileSync(new URL(`./public/${file}`, import.meta.url)));
      }
      const build = {
        version: hash.digest('hex').slice(0, 20),
        files: [...publicFiles, ...assets].map((file) => `/${file}`),
      };
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const BUILD = ${JSON.stringify(build)};\n${worker}`,
      });
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  plugins: [react(), serviceWorker()],
  define:
    command === 'build' && !loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL
      ? { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api') }
      : undefined,
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
}));
