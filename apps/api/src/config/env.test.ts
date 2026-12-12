import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadEnvironment } from './env.js';

describe('production environment', () => {
  const production = {
    NODE_ENV: 'production',
    AUTH_SECRET: randomBytes(32).toString('hex'),
    DATABASE_URL:
      'postgresql://test:non-production-fixture@localhost/test?sslmode=require&sslaccept=strict',
    TRUSTED_PROXY: 'loopback',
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
  it('defaults community off and rejects unsafe production proxy and TLS settings', () => {
    expect(loadEnvironment(production).COMMUNITY_ENABLED).toBe(false);
    expect(() => loadEnvironment({ ...production, TRUSTED_PROXY: 'staging-edge' })).toThrow(
      'staging',
    );
    expect(() =>
      loadEnvironment({
        ...production,
        DATABASE_URL: 'postgresql://test:fixture-secret@localhost/test',
      }),
    ).toThrow('TLS');
    expect(() => loadEnvironment({ ...production, AUTH_SECRET: '0'.repeat(64) })).toThrow(
      'AUTH_SECRET',
    );
    expect(() => loadEnvironment({ ...production, PORT: 'private-invalid-input' })).toThrow(
      /^Invalid configuration: PORT$/,
    );
  });
});
