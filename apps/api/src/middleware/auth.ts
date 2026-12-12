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

  try {
    const payload = verifyAuthToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        updatedAt: true,
        sessionVersion: true,
        operatorAccount: { select: { restrictedAt: true } },
      },
    });

    if (
      !user ||
      user.operatorAccount?.restrictedAt ||
      (payload.version ?? 0) !== user.sessionVersion
    ) {
      clearAuthCookie(res);
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    req.user = user;
    return next();
  } catch {
    clearAuthCookie(res);
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }
}
