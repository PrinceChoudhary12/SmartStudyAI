import { academicDeviceCookie } from './academicDevices.js';
import { verifyAuthToken } from '../lib/auth.js';
import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env.js';
import { comparePassword, createAuthToken, getCookieOptions, hashPassword } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { event } from '../lib/telemetry.js';
import { clearAuthCookie, requireAuth } from '../middleware/auth.js';

const authRouter = Router();
const credentialLimiter = rateLimit({
  limit: 60,
  windowMs: 15 * 60_000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication requests. Please try again later.' },
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z
    .string()
    .min(8)
    .max(128)
    .refine((password) => Buffer.byteLength(password) <= 72, 'Use at most 72 UTF-8 bytes.'),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
  })
  .strict();

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function buildPublicUser(user: {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

authRouter.post('/auth/register', credentialLimiter, async (req, res) => {
  const parseResult = registerSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid name, email, and password.',
      errors: parseResult.error.flatten().fieldErrors,
    });
  }

  const { name, email, password } = parseResult.data;
  const normalizedEmail = normalizeEmail(email);

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existingUser) {
    return res.status(409).json({
      success: false,
      message: 'An account with that email already exists.',
    });
  }

  try {
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        name,
        email: normalizedEmail,
        passwordHash,
      },
    });

    const token = createAuthToken({
      userId: user.id,
      email: user.email,
      version: user.sessionVersion,
    });
    res.cookie(env.AUTH_COOKIE_NAME, token, getCookieOptions());

    return res.status(201).json({
      success: true,
      data: buildPublicUser(user),
      message: 'Registration successful.',
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res
        .status(409)
        .json({ success: false, message: 'An account with that email already exists.' });
    }
    throw error;
  }
});

authRouter.post('/auth/login', credentialLimiter, async (req, res) => {
  const parseResult = loginSchema.safeParse(req.body);

  if (!parseResult.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid email and password.',
      errors: parseResult.error.flatten().fieldErrors,
    });
  }

  const { email, password } = parseResult.data;
  const normalizedEmail = normalizeEmail(email);

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { operatorAccount: { select: { restrictedAt: true } } },
  });

  if (!user) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password.',
    });
  }

  const matchesPassword = await comparePassword(password, user.passwordHash);

  if (!matchesPassword || user.operatorAccount?.restrictedAt) {
    event('warn', 'login_rejected');
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password.',
    });
  }

  const token = createAuthToken({
    userId: user.id,
    email: user.email,
    version: user.sessionVersion,
  });
  res.cookie(env.AUTH_COOKIE_NAME, token, getCookieOptions());

  return res.status(200).json({
    success: true,
    data: buildPublicUser(user),
    message: 'Login successful.',
  });
});

authRouter.post('/auth/logout', async (req, res) => {
  const deviceId = req.cookies?.[academicDeviceCookie];
  const token = req.cookies?.[env.AUTH_COOKIE_NAME];
  if (typeof deviceId === 'string' && typeof token === 'string') {
    try {
      const { userId } = verifyAuthToken(token);
      await prisma.pushDevice.deleteMany({ where: { id: deviceId, userId } });
    } catch {
      // The session still clears when a token has expired or the database is unreachable.
    }
  }
  const { httpOnly, secure, sameSite, path } = getCookieOptions();
  res.clearCookie(academicDeviceCookie, { httpOnly, secure, sameSite, path });
  clearAuthCookie(res);
  return res.status(200).json({
    success: true,
    message: 'Logout successful.',
  });
});

authRouter.get('/auth/me', requireAuth, async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      id: req.user?.id,
      name: req.user?.name,
      email: req.user?.email,
      createdAt: req.user?.createdAt,
      updatedAt: req.user?.updatedAt,
      onboardingComplete: req.user!.onboardingComplete,
    },
  });
});

authRouter.patch('/auth/me', requireAuth, async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid display name.',
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  const user = await prisma.user.update({
    where: { id: req.user!.id },
    data: { name: parsed.data.name },
    select: { id: true, name: true, email: true, createdAt: true, updatedAt: true },
  });
  return res
    .status(200)
    .json({ success: true, data: buildPublicUser(user), message: 'Profile updated.' });
});

export { authRouter };
