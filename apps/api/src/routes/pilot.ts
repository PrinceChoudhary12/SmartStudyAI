import { resolve } from 'node:path';
import express, { type Express } from 'express';

const csp =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'";

export function mountPilotFrontend(app: Express, directory = resolve('public')) {
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, message: 'API route unavailable.' });
  });
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': csp,
      'Strict-Transport-Security': 'max-age=31536000',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
    next();
  });
  app.use(
    '/assets',
    express.static(resolve(directory, 'assets'), {
      setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'),
      immutable: true,
      maxAge: '365d',
      index: false,
      dotfiles: 'deny',
      fallthrough: false,
    }),
  );
  const pwaFiles = ['/sw.js', '/manifest.webmanifest', '/favicon.ico'];
  app.get(pwaFiles, (req, res, next) => {
    return res.sendFile(req.path.slice(1), { root: directory }, (error) => {
      if (error) next(error);
    });
  });
  app.use(
    '/brand',
    express.static(resolve(directory, 'brand'), {
      index: false,
      dotfiles: 'deny',
      fallthrough: false,
    }),
  );
  app.use(
    '/pwa',
    express.static(resolve(directory, 'pwa'), {
      index: false,
      dotfiles: 'deny',
      fallthrough: false,
    }),
  );
  app.get('/{*route}', (req, res, next) => {
    if (req.path.includes('.') || !req.accepts('html')) return next();
    return res.sendFile('index.html', { root: directory }, (error) => {
      if (error) next(error);
    });
  });
}
