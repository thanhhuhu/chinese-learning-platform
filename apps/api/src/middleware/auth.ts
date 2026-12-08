import type { NextFunction, Request, Response } from 'express';
import type { Db, SupabaseFactory } from '../lib/supabase';
import { unauthorized } from '../lib/errors';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: { id: string; email?: string };
      db?: Db;
    }
  }
}

export function requireAuth(supabase: SupabaseFactory) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return next(unauthorized());
    const user = await supabase.verify(token);
    if (!user) return next(unauthorized());
    req.user = user;
    req.db = supabase.forUser(token);
    next();
  };
}

/** Narrowing helper for handlers mounted behind requireAuth. */
export function ctx(req: Request): { db: Db; userId: string } {
  if (!req.db || !req.user) throw unauthorized();
  return { db: req.db, userId: req.user.id };
}
