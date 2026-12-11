import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const developmentAuthSecret = 'dev-auth-secret-change-me-please-1234';
const exampleAuthSecret = 'replace-with-a-long-random-secret-at-least-32-characters';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  APP_NAME: z.string().default('SmartStudy AI'),
  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres@localhost:5432/smartstudy_ai?schema=public'),
  AUTH_SECRET: z.string().min(32).default(developmentAuthSecret),
  AUTH_COOKIE_NAME: z.string().default('smartstudy_session'),
});

export function loadEnvironment(values: NodeJS.ProcessEnv) {
  const config = envSchema.parse(values);
  if (config.NODE_ENV === 'production') {
    if ([developmentAuthSecret, exampleAuthSecret].includes(config.AUTH_SECRET)) {
      throw new Error('Set a unique AUTH_SECRET before starting the production API.');
    }
    if (!values.DATABASE_URL) {
      throw new Error('Set DATABASE_URL before starting the production API.');
    }
    for (const origin of [config.CORS_ORIGIN, config.WEB_ORIGIN]) {
      const url = new URL(origin);
      if (url.protocol !== 'https:' || url.origin !== origin) {
        throw new Error('Set CORS_ORIGIN and WEB_ORIGIN to HTTPS origins.');
      }
    }
  }
  return config;
}

export const env = loadEnvironment(process.env);
