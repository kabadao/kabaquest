import { Router } from 'express';
import type { IStorage } from '../storage';
import { createKasContractClient, KasClaimError, type KasContractClient } from '../services/kasContract';
import crypto from 'node:crypto';
import { z } from 'zod';
import { uuidToHex16 } from '../utils/sbt';

const WALLET_REGEX = /^[CG][A-Z0-9]{55}$/i;

const claimSchema = z.object({
  walletAddress: z.string().regex(WALLET_REGEX, 'walletAddress must be a valid Stellar address'),
  eventId: z.string().uuid().optional(),
  amount: z.string().optional(), // KAS units, optional override
  notes: z.string().max(1024).optional(),
});

type Deps = {
  storage: IStorage;
  contract?: KasContractClient;
};

export function createKasRouter(deps: Deps): Router {
  const router = Router();
  const contract = deps.contract ?? createKasContractClient();

  router.get('/logs', async (req, res) => {
    const limitParam = Number(req.query.limit ?? 10);
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 50) : 10;
    try {
      const logs = await deps.storage.listKasFaucetLogs(limit);
      return res.json({ logs });
    } catch (error) {
      console.error('[KAS] list logs failed', error);
      return res.status(500).json({ error: 'list_logs_failed' });
    }
  });

  router.get('/return-logs', async (req, res) => {
    const limitParam = Number(req.query.limit ?? 10);
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 10;
    try {
      const records = await deps.storage.listReturnTransactions(limit);
      const logs = records.map((row: any) => ({
        id: row.id,
        eventParticipantId: row.eventParticipantId,
        amount: row.amount?.toString?.() ?? String(row.amount ?? ''),
        status: row.status,
        txHash: row.transactionHash,
        fromAddress: row.fromAddress,
        toAddress: row.toAddress,
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt.toISOString()
            : typeof row.createdAt === 'string'
            ? row.createdAt
            : new Date(row.createdAt).toISOString(),
        memo: row.memo ?? null,
        metadata: row.metadata ?? null,
      }));
      return res.json({ logs });
    } catch (error) {
      console.error('[KAS] list return logs failed', error);
      return res.status(500).json({ error: 'list_return_logs_failed' });
    }
  });

  router.post('/claim', async (req, res) => {
    const parsed = claimSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }

    try {
      const payload = parsed.data;
      const participant = await deps.storage.getParticipantByWalletAddress(payload.walletAddress);
      if (!participant) {
        return res.status(404).json({ error: 'participant_not_found' });
      }

      const eventId = payload.eventId ?? participant.eventId;
      if (!eventId) {
        return res.status(400).json({ error: 'event_id_required' });
      }

      // Call (mock) contract
      const result = await contract.claim({
        eventId,
        recipientAddress: payload.walletAddress,
        amount: payload.amount,
      });

      // Persist logs (transaction + faucet)
      const treasury = process.env.KAS_TREASURY_ADDRESS ?? 'TREASURY';
      const trx = await deps.storage.createTransaction({
        participantId: participant.id,
        fromAddress: treasury,
        toAddress: payload.walletAddress,
        amount: result.amount,
        transactionHash: result.txHash,
        status: 'confirmed',
        assetCode: 'KAS',
      });

      try {
        const staffId = (req as any).userId ?? null;
        const rawIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || '';
        const ua = (req.headers['user-agent'] as string) || '';
        const staffIpHash = rawIp ? crypto.createHash('sha256').update(rawIp).digest('hex') : null;
        const staffUaHash = ua ? crypto.createHash('sha256').update(ua).digest('hex') : null;
        await deps.storage.createKasFaucetLog({
          eventParticipantId: participant.id,
          amount: result.amount,
          txHash: result.txHash,
          status: 'confirmed',
          staffId,
          staffIpHash,
          staffUaHash,
        });
      } catch (e) {
        // Non-fatal: continue
        console.warn('[KAS] failed to write faucet log', e);
      }

      return res.status(201).json({
        ok: true,
        eventId,
        participantId: participant.id,
        walletAddress: payload.walletAddress,
        amount: result.amount,
        txHash: result.txHash,
        createdAt: new Date(result.timestamp * 1000).toISOString(),
        transactionId: trx?.id,
      });
    } catch (error) {
      if (error instanceof KasClaimError) {
        console.error('[KAS] claim failed', { message: error.message, reason: error.reason, meta: error.meta });
        return res.status(500).json({
          error: 'claim_failed',
          reason: error.reason ?? null,
          message: error.message,
          meta: error.meta,
        });
      }
      console.error('[KAS] claim failed', error);
      return res.status(500).json({
        error: 'claim_failed',
        reason: null,
        message: error instanceof Error ? error.message : 'unknown',
        meta: {},
      });
    }
  });

  const faucetSchema = z.object({
    eventId: z.string().uuid(),
    amountKas: z.string().regex(/^[0-9]+(\.[0-9]{1,7})?$/, 'amountKas must be a decimal with up to 7 places'),
    cooldownSecs: z.number().int().positive().max(60 * 60 * 24 * 30),
    enabled: z.boolean(),
  });

  router.post('/faucet-config', async (req, res) => {
    const parsed = faucetSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    try {
      const { eventId, amountKas, cooldownSecs, enabled } = parsed.data;
      const amountMinimal = kasToMinimal(amountKas);
      const caller = (req as any).userId ? undefined : undefined; // keep placeholder
      const callerAddress = process.env.KAS_CALLER_ADDRESS || process.env.KAS_ADMIN_ADDRESS || '';
      const hex = uuidToHex16(eventId);
      const result = await contract.setFaucetConfig({ eventId, amountMinimal, cooldownSecs, enabled, caller: callerAddress });
      return res.status(200).json({ ok: true, eventId, amountMinimal: String(amountMinimal), cooldownSecs, enabled, txHash: result.txHash });
    } catch (error) {
      console.error('[KAS] set_faucet_config failed', error);
      return res.status(500).json({ error: 'faucet_config_failed', details: error instanceof Error ? error.message : 'unknown' });
    }
  });

  const removeSchema = z.object({ eventId: z.string().uuid() });
  router.delete('/faucet-config', async (req, res) => {
    const parsed = removeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    try {
      const { eventId } = parsed.data;
      const callerAddress = process.env.KAS_CALLER_ADDRESS || process.env.KAS_ADMIN_ADDRESS || '';
      const result = await contract.removeFaucetConfig({ eventId, caller: callerAddress });
      return res.status(200).json({ ok: true, eventId, txHash: result.txHash });
    } catch (error) {
      console.error('[KAS] remove_faucet_config failed', error);
      return res.status(500).json({ error: 'remove_faucet_config_failed', details: error instanceof Error ? error.message : 'unknown' });
    }
  });

  function kasToMinimal(amountKas: string): string {
    const [ints, frac = ''] = amountKas.split('.');
    const fracPadded = (frac + '0000000').slice(0, 7);
    const minimal = BigInt(ints || '0') * BigInt(10000000) + BigInt(fracPadded || '0');
    return minimal.toString();
  }

  return router;
}
