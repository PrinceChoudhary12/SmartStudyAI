import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.js';
import { requireAuth, requireOnboarded } from '../../middleware/auth.js';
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
  requireOnboarded,
  (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  },
  (req, res, next) => {
    if (env.COMMUNITY_ENABLED) return next();
    if (req.method === 'GET' && req.path === '/profile') {
      return res.json({ success: true, data: { enabled: false, moderator: false, profile: null } });
    }
    if (req.method === 'GET' && req.path === '/notifications') {
      return res.json({ success: true, data: { items: [], next: null, unread: 0 } });
    }
    return res
      .status(403)
      .json({ success: false, message: 'Community features are disabled by the operator.' });
  },
  communityLimiter,
  social,
  groups,
  challenges,
  safety,
);
