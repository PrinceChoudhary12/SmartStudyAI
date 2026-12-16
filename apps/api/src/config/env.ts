import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const developmentAuthSecret = 'dev-auth-secret-change-me-please-1234';
const exampleAuthSecret = 'replace-with-a-long-random-secret-at-least-32-characters';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
  DEPLOYMENT_MODE: z.enum(['standard', 'pilot']).default('standard'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  BIND_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
  TRUSTED_PROXY: z.enum(['none', 'loopback', 'staging-edge']).default('none'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  APP_NAME: z.string().min(1).max(80).default('SmartStudy AI'),
  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres@localhost:5432/smartstudy_ai?schema=public'),
  AUTH_SECRET: z.string().min(32).default(developmentAuthSecret),
  AUTH_COOKIE_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .default('smartstudy_session'),
  COMMUNITY_ENABLED: z.enum(['true', 'false']).optional(),
  LOG_LEVEL: z.enum(['info', 'warn', 'silent']).optional(),
});

export function loadEnvironment(values: NodeJS.ProcessEnv) {
  const parsed = envSchema.safeParse(values);
  if (!parsed.success)
    throw new Error(
      `Invalid configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
    );
  const config = parsed.data;
  const stage = config.APP_ENV ?? config.NODE_ENV;
  if (config.NODE_ENV !== 'production' && stage !== config.NODE_ENV)
    throw new Error('Staging and production require NODE_ENV=production.');
  if (config.DEPLOYMENT_MODE === 'pilot') {
    if (
      stage !== 'production' ||
      config.NODE_ENV !== 'production' ||
      config.BIND_HOST !== '0.0.0.0' ||
      config.TRUSTED_PROXY !== 'none' ||
      config.WEB_ORIGIN !== config.CORS_ORIGIN
    ) {
      throw new Error(
        'Pilot mode requires production, one HTTPS origin, and no trusted forwarding headers.',
      );
    }
    if (
      config.COMMUNITY_ENABLED === 'true' ||
      (values.AI_PROVIDER &&
        values.AI_PROVIDER !== 'disabled' &&
        !(values.AI_PROVIDER === 'compatible' && values.AI_GROQ_OWNER_PILOT === 'yes'))
    ) {
      throw new Error('Pilot mode requires AI and community to stay disabled.');
    }
  }
  if (config.NODE_ENV === 'production') {
    if (stage !== 'staging' && stage !== 'production')
      throw new Error('Invalid APP_ENV for production Node runtime.');
    if (
      [developmentAuthSecret, exampleAuthSecret].includes(config.AUTH_SECRET) ||
      !/^[a-f0-9]{64,}$/i.test(config.AUTH_SECRET) ||
      new Set(config.AUTH_SECRET.toLowerCase()).size < 10
    ) {
      throw new Error('Set AUTH_SECRET to at least 32 random bytes encoded as hexadecimal.');
    }
    if (!values.DATABASE_URL)
      throw new Error('Set DATABASE_URL before starting the production API.');
    let database: URL;
    try {
      database = new URL(config.DATABASE_URL);
    } catch {
      throw new Error('DATABASE_URL must be a PostgreSQL connection URL.');
    }
    if (
      !['postgresql:', 'postgres:'].includes(database.protocol) ||
      !database.username ||
      !database.password ||
      !database.hostname ||
      database.pathname.length < 2 ||
      database.hash ||
      ['postgres', 'password', 'changeme'].includes(database.password.toLowerCase())
    ) {
      throw new Error('DATABASE_URL must specify PostgreSQL and dedicated database credentials.');
    }
    if (
      stage === 'production' &&
      (database.searchParams.get('sslmode') !== 'require' ||
        database.searchParams.get('sslaccept') !== 'strict')
    ) {
      throw new Error(
        'Production DATABASE_URL requires sslmode=require and sslaccept=strict (TLS).',
      );
    }
    if (database.searchParams.get('sslaccept') === 'accept_invalid_certs')
      throw new Error('DATABASE_URL must verify TLS certificates.');
    for (const origin of [config.CORS_ORIGIN, config.WEB_ORIGIN]) {
      let url: URL;
      try {
        url = new URL(origin);
      } catch {
        throw new Error('Set CORS_ORIGIN and WEB_ORIGIN to exact HTTPS origins.');
      }
      if (url.protocol !== 'https:' || url.origin !== origin)
        throw new Error('Set CORS_ORIGIN and WEB_ORIGIN to exact HTTPS origins.');
    }
    if (config.TRUSTED_PROXY === 'staging-edge' && stage !== 'staging')
      throw new Error('The staging proxy is limited to isolated staging.');
    if (config.TRUSTED_PROXY === 'loopback' && config.BIND_HOST !== '127.0.0.1')
      throw new Error('A loopback proxy requires loopback API binding.');
    if (
      stage === 'production' &&
      config.DEPLOYMENT_MODE === 'standard' &&
      config.TRUSTED_PROXY !== 'loopback'
    )
      throw new Error('Production requires the loopback reverse proxy.');
  }
  return {
    ...config,
    APP_ENV: stage,
    COMMUNITY_ENABLED:
      config.COMMUNITY_ENABLED === undefined
        ? config.NODE_ENV !== 'production'
        : config.COMMUNITY_ENABLED === 'true',
    LOG_LEVEL: config.LOG_LEVEL ?? (config.NODE_ENV === 'test' ? 'silent' : 'info'),
  };
}

export const env = loadEnvironment(process.env);
