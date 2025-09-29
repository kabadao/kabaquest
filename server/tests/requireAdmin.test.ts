import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { requireAdmin } from '../middleware/requireAdmin';

describe('requireAdmin middleware', () => {
  it('returns 401 when no auth header present', async () => {
    const app = express();
    app.get('/secure', requireAdmin as any, (_req, res) => res.json({ ok: true }));

    const res = await request(app).get('/secure');
    expect(res.status).toBe(401);
  });
});

