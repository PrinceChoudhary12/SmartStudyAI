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

app.use((error: Error, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(error);
  const status = (error as Error & { status?: number }).status;
  if (status === 400 || status === 413 || status === 415) {
    return res.status(status).json({ success: false, message: 'Unable to read the request body.' });
  }

  event('warn', 'application_error', { requestId: String(res.getHeader('X-Request-Id') ?? '') });

  res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
});
