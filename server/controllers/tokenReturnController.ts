import { Router, type Request, type Response } from 'express';
import type { IStorage } from '../storage';
import { z } from 'zod';
import { createTokenReturnService, TokenReturnService } from '../services/tokenReturnService';

type Deps = {
  storage: IStorage;
  service?: TokenReturnService;
};

const stellarAddress = /^[CG][A-Z0-9]{55}$/i;

const querySchema = z.object({
  participantId: z.string().uuid('participantId must be a uuid').optional(),
  limit: z
    .string()
    .regex(/^\d+$/, 'limit must be a number')
    .transform((v) => Number(v))
    .optional(),
});

const signedInvocationSchema = z.object({
  tx: z.string().min(1),
  simulationResult: z
    .object({
      auth: z.array(z.string()).min(1),
      retval: z.string().optional().nullable(),
      events: z.array(z.string()).optional().nullable(),
    })
    .passthrough(),
  simulationTransactionData: z.string().min(1),
}).passthrough();

const transferSchema = z.object({
  participantId: z.string().uuid().optional(),
  amountKas: z
    .string()
    .regex(/^[0-9]+(\.[0-9]{1,7})?$/, 'amountKas must be a decimal with up to 7 places'),
  memo: z.string().max(120).optional().nullable(),
  signedXdr: z.string().min(1).optional(),
  signedInvocation: signedInvocationSchema.optional(),
});

function resolveParticipantId(req: Request, res: Response, providedId?: string): string | null {
  const auth = req.participantAuth;
  if (!auth) {
    res.status(401).json({ error: 'unauthorized', message: 'participant auth required' });
    return null;
  }
  if (providedId && providedId !== auth.participantId) {
    res.status(403).json({ error: 'forbidden', message: 'participant mismatch' });
    return null;
  }
  return auth.participantId;
}

export function createTokenReturnRouter({ storage, service }: Deps): Router {
  const router = Router();
  const svc = service ?? createTokenReturnService({ storage });

  router.get('/balance', async (req, res) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    try {
      const participantId = resolveParticipantId(req, res, parsed.data.participantId);
      if (!participantId) return;
      const data = await svc.getBalance(participantId);
      return res.json(data);
    } catch (error) {
      console.error('[token-return] balance failed', error);
      return res.status(500).json({ error: 'balance_unavailable' });
    }
  });

  router.post('/transfer', async (req, res) => {
    const parsed = transferSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    try {
      const participantId = resolveParticipantId(req, res, parsed.data.participantId);
      if (!participantId) return;
      const { amountKas, memo, signedXdr, signedInvocation } = parsed.data;
      const result = await svc.transfer({
        participantId,
        amountKas,
        memo: memo ?? null,
        signedXdr,
        signedInvocation: signedInvocation ?? null,
      });
      return res.status(201).json({ ok: true, transaction: result.transaction, participant: result.participant });
    } catch (error) {
      console.error('[token-return] transfer failed', error);
      const message = error instanceof Error ? error.message : 'unknown';
      if (message === 'participant_wallet_missing') return res.status(404).json({ error: 'participant_wallet_missing' });
      if (message === 'wallet_not_ready') return res.status(409).json({ error: 'wallet_not_ready' });
      if (message === 'invalid_amount') return res.status(400).json({ error: 'invalid_amount' });
      if (message === 'amount_below_minimum') return res.status(400).json({ error: 'amount_below_minimum' });
      if (message === 'signed_xdr_required') return res.status(400).json({ error: 'signed_xdr_required' });
      if (message === 'signed_invocation_required') return res.status(400).json({ error: 'signed_invocation_required' });

      const errorStatusMap: Record<string, number> = {
        soroban_unavailable: 503,
        launchtube_unavailable: 503,
        soroban_timeout: 504,
        launchtube_timeout: 504,
        submission_failed: 502,
        signed_invocation_invalid: 400,
        signed_invocation_expired: 409,
        sponsor_sign_failed: 500,
      };
      if (message in errorStatusMap) {
        return res.status(errorStatusMap[message]).json({ error: message });
      }
      return res.status(500).json({ error: 'transfer_failed', details: message });
    }
  });

  router.get('/history', async (req, res) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    try {
      const participantId = resolveParticipantId(req, res, parsed.data.participantId);
      if (!participantId) return;
      const limit = parsed.data.limit ?? 10;
      const rows = await svc.listHistory(participantId, limit);
      return res.json({ logs: rows });
    } catch (error) {
      console.error('[token-return] history failed', error);
      return res.status(500).json({ error: 'history_unavailable' });
    }
  });

  return router;
}
