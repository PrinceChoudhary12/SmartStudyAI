import type { Request, Response, RequestHandler } from 'express';
import { ZodError, z } from 'zod';
import { CommunityError, identifier, requireCondition } from '../../lib/community/policy.js';

export const route =
  (handler: (req: Request, res: Response, userId: string) => Promise<unknown>): RequestHandler =>
  async (req, res, next) => {
    try {
      requireCondition(req.user, 401, 'Authentication required.');
      const data = await handler(req, res, req.user.id);
      res.json({ success: true, data });
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({ success: false, message: 'Check the supplied community fields.' });
        return;
      }
      if (error instanceof CommunityError) {
        res.status(error.status).json({ success: false, message: error.message });
        return;
      }
      next(error);
    }
  };

export const id = (req: Request, name = 'id') => identifier.parse(req.params[name]);
export const cursor = (req: Request) =>
  z.object({ before: identifier.optional() }).parse(req.query).before;
