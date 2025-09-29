import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createKasRouter } from '../controllers/kasController';

function requireAdminStub(_req: any, _res: any, next: any) { ( _req as any ).userId = 'admin-user-id'; next(); }

describe('KAS Controller (admin API)', () => {
  it('POST /api/kas/claim returns 201 with txHash and amount', async () => {
    const app = express();
    app.use(express.json());

    const fakeStorage = {
      getParticipantByWalletAddress: async (_addr: string) => ({ id: 'ep1', eventId: '11111111-1111-4111-8111-111111111111' }),
      createTransaction: async (_t: any) => ({ id: 'trx1' }),
      createKasFaucetLog: async (_l: any) => ({ id: 'log1' }),
      listKasFaucetLogs: async (_limit: number) => [],
    } as any;

    const fakeContract = {
      claim: async (_input: any) => ({ txHash: 'a'.repeat(64), timestamp: Math.floor(Date.now()/1000), amount: '30.0000000' })
    } as any;

    app.use('/api/kas', requireAdminStub, createKasRouter({ storage: fakeStorage, contract: fakeContract }));

    const addr = 'G' + 'A'.repeat(55);
    const res = await request(app)
      .post('/api/kas/claim')
      .set('Authorization', 'Bearer admin-user-id')
      .send({ walletAddress: addr });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.txHash).toMatch(/^[a-f0-9]{64}$/i);
    expect(res.body.amount).toBe('30.0000000');
  });

  it('POST /api/kas/claim validates walletAddress format', async () => {
    const app = express();
    app.use(express.json());

    const fakeStorage = {
      getParticipantByWalletAddress: async (_addr: string) => null,
      createTransaction: async (_t: any) => ({ id: 'trx1' }),
      createKasFaucetLog: async (_l: any) => ({ id: 'log1' }),
      listKasFaucetLogs: async (_limit: number) => [],
    } as any;

    app.use('/api/kas', requireAdminStub, createKasRouter({ storage: fakeStorage } as any));

    const res = await request(app)
      .post('/api/kas/claim')
      .set('Authorization', 'Bearer admin-user-id')
      .send({ walletAddress: 'INVALID' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_request');
  });

  it('GET /api/kas/logs returns latest logs', async () => {
    const app = express();
    app.use(express.json());

    const fakeLogs = [
      { id: 'l1', eventParticipantId: 'ep1', amount: '30.0000000', txHash: 'b'.repeat(64), status: 'confirmed', createdAt: new Date() },
    ];

    const fakeStorage = {
      listKasFaucetLogs: async (_limit: number) => fakeLogs,
      getParticipantByWalletAddress: async (_addr: string) => ({ id: 'ep1', eventId: '11111111-1111-4111-8111-111111111111' }),
      createTransaction: async (_t: any) => ({ id: 'trx1' }),
      createKasFaucetLog: async (_l: any) => ({ id: 'log1' })
    } as any;

    app.use('/api/kas', requireAdminStub, createKasRouter({ storage: fakeStorage } as any));

    const res = await request(app)
      .get('/api/kas/logs?limit=10')
      .set('Authorization', 'Bearer admin-user-id');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.logs)).toBe(true);
    expect(res.body.logs[0].id).toBe('l1');
  });
});
