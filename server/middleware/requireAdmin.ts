import type { Request, Response, NextFunction } from 'express';
import { db } from '../db';
import { users } from '@shared/schema';
import { eq } from 'drizzle-orm';

function extractUserId(req: Request): string | null {
  // Priority 1: Authorization: Bearer <userId>
  const auth = req.headers['authorization'];
  if (auth && typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice('Bearer '.length).trim();
    // MVP: token は userId を直接渡す（将来はJWT/セッションに置換）
    if (token && /[0-9a-fA-F-]{36}/.test(token)) return token;
  }

  // Priority 2: X-User-Id header（パスキー連携が整うまでの暫定）
  const hdr = req.headers['x-user-id'];
  if (typeof hdr === 'string' && /[0-9a-fA-F-]{36}/.test(hdr)) return hdr;

  return null;
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = extractUserId(req);
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized', message: 'Authentication required' });
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      return res.status(401).json({ error: 'unauthorized', message: 'User not found' });
    }

    if (!user.isAdmin) {
      return res.status(403).json({ error: 'forbidden', message: 'Admin privilege required' });
    }

    (req as any).userId = userId;
    return next();
  } catch (err) {
    console.error('requireAdmin error', err);
    return res.status(500).json({ error: 'internal_error' });
  }
}

export type { Request, Response, NextFunction };

