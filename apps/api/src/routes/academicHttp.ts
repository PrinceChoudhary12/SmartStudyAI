import type { Request, Response, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { CommunityError } from '../lib/community/policy.js';

export const academicRoute =
  (handler: (req: Request, res: Response, userId: string) => Promise<unknown>): RequestHandler =>
  async (req, res, next) => {
    try {
      const data = await handler(req, res, req.user!.id);
      res.json({ success: true, data });
    } catch (error) {
      if (error instanceof ZodError || error instanceof RangeError) {
        res
          .status(400)
          .json({ success: false, message: 'Check the academic fields and time zone.' });
      } else if (error instanceof CommunityError) {
        res.status(error.status).json({ success: false, message: error.message });
      } else next(error);
    }
  };
