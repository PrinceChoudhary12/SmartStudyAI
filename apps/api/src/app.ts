import { Prisma } from '@prisma/client';
import { performance } from 'node:perf_hooks';
import { academicDevicesRouter } from './routes/academicDevices.js';
import { academicSchedulerRouter } from './routes/academicScheduler.js';
import { academicRouter } from './routes/academic.js';
import { mountPilotFrontend } from './routes/pilot.js';
import { privacyRouter } from './routes/privacy.js';
import { adminRouter } from './routes/admin.js';
import { assistantRouter } from './routes/assistant.js';
import { communityRouter } from './routes/community/index.js';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { event, instrument } from './lib/telemetry.js';
import { env } from './config/env.js';
import { authRouter } from './routes/auth.js';
import { brainGymRouter } from './routes/brainGym.js';
import { healthRouter } from './routes/health.js';
import { learningRouter } from './routes/learning.js';
import { plannerRouter } from './routes/planner.js';
import { progressRouter } from './routes/progress.js';
import { profileRouter } from './routes/profile.js';
import { studyRouter } from './routes/study.js';

export const app = express();
app.disable('x-powered-by');
app.set('query parser', 'extended');
if (env.TRUSTED_PROXY !== 'none') {
  app.set('trust proxy', env.TRUSTED_PROXY === 'loopback' ? 'loopback' : '172.31.187.10/32');
}
app.use(instrument);
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  });
  next();
});

app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
  }),
);
app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (
    origin &&
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    origin !== env.CORS_ORIGIN &&
    origin !== env.WEB_ORIGIN
  ) {
    return res.status(403).json({ success: false, message: 'Request origin is not allowed.' });
  }
  return next();
});
app.use(express.json({ limit: '32kb', inflate: false }));
app.use(cookieParser());

app.use('/api', authRouter);
app.use('/api', academicDevicesRouter);
app.use('/api', academicRouter);
app.use('/api', academicSchedulerRouter);
app.use('/api', healthRouter);
app.use('/api', adminRouter);
app.use('/api', privacyRouter);
app.use('/api', assistantRouter);
app.use('/api', communityRouter);
app.use('/api', progressRouter);
app.use('/api', studyRouter);
app.use('/api', learningRouter);
app.use('/api', brainGymRouter);
app.use('/api', plannerRouter);
app.use('/api', profileRouter);

if (env.DEPLOYMENT_MODE === 'pilot') mountPilotFrontend(app);

const retryableDatabaseCodes = new Set([
  'P1001',
  'P1002',
  'P1008',
  'P1017',
  'P2024',
  'P2028',
  'P2034',
]);

app.use((error: Error, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(error);
  const status = (error as Error & { status?: number }).status;
  if (status === 400 || status === 413 || status === 415) {
    return res.status(status).json({ success: false, message: 'Unable to read the request body.' });
  }

  const requestId = String(res.getHeader('X-Request-Id') ?? '');
  const code =
    error instanceof Prisma.PrismaClientKnownRequestError
      ? error.code
      : error instanceof Prisma.PrismaClientInitializationError
        ? error.errorCode
        : undefined;
  if (code && /^P[0-9]{4}$/.test(code)) {
    const route: unknown = req.route?.path;
    const operation: unknown = res.locals.databaseOperation;
    event('warn', 'database_request_error', {
      requestId,
      code,
      operation:
        typeof operation === 'string'
          ? operation
          : typeof route === 'string'
            ? `${req.method} ${route}`
            : req.method,
      durationMs: Math.round(performance.now() - res.locals.requestStartedAt),
    });
    if (retryableDatabaseCodes.has(code)) {
      res.set('Retry-After', '2');
      return res
        .status(503)
        .json({ success: false, message: 'Database temporarily unavailable. Please try again.' });
    }
  } else {
    event('warn', 'application_error', { requestId });
  }

  res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
});
