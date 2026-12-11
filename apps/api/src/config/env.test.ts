import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadEnvironment } from './env.js';

describe('production environment', () => {
  const production = {
    NODE_ENV: 'production',
    AUTH_SECRET: randomBytes(32).toString('hex'),
    DATABASE_URL: 'postgresql://test@localhost/test',
    WEB_ORIGIN: 'https://study.example.com',
    CORS_ORIGIN: 'https://study.example.com',
  };

  it('requires a unique signing secret and explicit database', () => {
    expect(() => loadEnvironment({ ...production, AUTH_SECRET: undefined })).toThrow('AUTH_SECRET');
    expect(() => loadEnvironment({ ...production, DATABASE_URL: undefined })).toThrow(
      'DATABASE_URL',
    );
  });

  it('requires exact HTTPS origins', () => {
    expect(() => loadEnvironment({ ...production, CORS_ORIGIN: '*' })).toThrow();
    expect(() =>
      loadEnvironment({ ...production, WEB_ORIGIN: 'http://study.example.com' }),
    ).toThrow('HTTPS');
    expect(loadEnvironment(production).NODE_ENV).toBe('production');
  });
});
