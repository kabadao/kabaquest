import type { Request, Response, NextFunction } from 'express';
import { ParticipantTokenError, verifyParticipantToken, type ParticipantAuthClaims } from '../auth/participantToken';

declare module 'express-serve-static-core' {
  interface Request {
    participantAuth?: ParticipantAuthClaims & { token: string };
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice('Bearer '.length).trim();
  }
  const tokenFromQuery = typeof req.query.token === 'string' ? req.query.token : null;
  if (tokenFromQuery) return tokenFromQuery;
  return null;
}

export function requireParticipantAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'unauthorized', message: 'Authentication required' });
    }
    const claims = verifyParticipantToken(token);
    req.participantAuth = { ...claims, token };
    return next();
  } catch (error) {
    if (error instanceof ParticipantTokenError) {
      const status = error.message === 'token_expired' ? 401 : 401;
      return res.status(status).json({ error: 'unauthorized', message: error.message });
    }
    console.error('[participant-auth] unexpected error', error);
    return res.status(500).json({ error: 'internal_error' });
  }
}

export type { ParticipantAuthClaims };
