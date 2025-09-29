import type { NextFunction, Request, Response, RequestHandler } from 'express';

type RateLimitState = {
  count: number;
  expiresAt: number;
};

type RateLimitOptions = {
  windowMs?: number;
  max?: number;
  keyGenerator?: (req: Request) => string;
};

const globalStore = new Map<string, RateLimitState>();
let lastCleanup = Date.now();

function getWindowMs(options?: RateLimitOptions): number {
  const envValue = Number.parseInt(process.env.RATE_LIMIT_WINDOW_MS ?? '', 10);
  const fromEnv = Number.isFinite(envValue) && envValue > 0 ? envValue : undefined;
  return options?.windowMs ?? fromEnv ?? 60_000;
}

function getMax(options?: RateLimitOptions): number {
  const envValue = Number.parseInt(process.env.RATE_LIMIT_MAX ?? '', 10);
  const fromEnv = Number.isFinite(envValue) && envValue > 0 ? envValue : undefined;
  return options?.max ?? fromEnv ?? 120;
}

function cleanupExpired(now: number) {
  if (now - lastCleanup < 30_000) return;
  globalStore.forEach((state, key) => {
    if (state.expiresAt <= now) {
      globalStore.delete(key);
    }
  });
  lastCleanup = now;
}

export function rateLimit(options?: RateLimitOptions): RequestHandler {
  const windowMs = getWindowMs(options);
  const max = getMax(options);

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
    const key = options?.keyGenerator?.(req) ?? req.ip ?? 'anonymous';
    const now = Date.now();
    cleanupExpired(now);

    const existing = globalStore.get(key);
    const baseState: RateLimitState = existing && existing.expiresAt > now
      ? existing
      : { count: 0, expiresAt: now + windowMs };

    baseState.count += 1;

    if (baseState.count > max) {
      const retryAfterSeconds = Math.max(Math.ceil((baseState.expiresAt - now) / 1000), 1);
      res.setHeader('Retry-After', retryAfterSeconds.toString());
      res.status(429).json({
        error: 'Too many requests',
        retryAfter: retryAfterSeconds,
      });
      return;
    }

    globalStore.set(key, baseState);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(max - baseState.count, 0)));
    res.setHeader('X-RateLimit-Reset', String(Math.floor(baseState.expiresAt / 1000)));

    next();
  };
}
