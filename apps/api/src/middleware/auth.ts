import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { getCookieOptions, verifyAuthToken } from '../lib/auth.js';
import { env } from '../config/env.js';

export function clearAuthCookie(res: Response) {
  const { httpOnly, sameSite, secure, path } = getCookieOptions();
  res.clearCookie(env.AUTH_COOKIE_NAME, { httpOnly, sameSite, secure, path });
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[env.AUTH_COOKIE_NAME];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  let payload: ReturnType<typeof verifyAuthToken>;
  try {
    payload = verifyAuthToken(token);
  } catch {
    clearAuthCookie(res);
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  res.locals.databaseOperation = 'auth.session_lookup';
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      updatedAt: true,
      sessionVersion: true,
      educationProfile: { select: { onboardingCompletedAt: true } },
      operatorAccount: { select: { restrictedAt: true } },
    },
  });
  delete res.locals.databaseOperation;

  if (
    !user ||
    user.operatorAccount?.restrictedAt ||
    (payload.version ?? 0) !== user.sessionVersion
  ) {
    clearAuthCookie(res);
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    onboardingComplete: Boolean(user.educationProfile?.onboardingCompletedAt),
  };
  return next();
}

export function requireOnboarded(req: Request, res: Response, next: NextFunction) {
  if (!req.user?.onboardingComplete) {
    return res.status(403).json({
      success: false,
      message: 'Complete your academic profile before using study tools.',
    });
  }
  return next();
}
