import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../../middleware/auth.js';
import { challenges } from './challenges.js';
import { groups } from './groups.js';
import { safety } from './safety.js';
import { social } from './social.js';

const areaPaths = new Set([
  'profile',
  'discover',
  'connections',
  'blocks',
  'messages',
  'groups',
  'challenge-quizzes',
  'challenges',
  'activities',
  'leaderboard',
  'notifications',
  'reports',
  'moderation',
]);

const communityLimiter = rateLimit({
  windowMs: 60_000,
  limit: (req) => (req.method === 'GET' ? 360 : 120),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => {
    if (req.method !== 'GET') return `${req.user!.id}:write`;
    const area = req.path.split('/')[1] ?? '';
    return `${req.user!.id}:read:${areaPaths.has(area) ? area : 'other'}`;
  },
  message: { success: false, message: 'Too many community requests. Please try again shortly.' },
});

export const communityRouter = Router();
communityRouter.use(
  '/community',
  requireAuth,
  (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  },
  communityLimiter,
  social,
  groups,
  challenges,
  safety,
);
