import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import type { IStorage } from '../storage';
import {
  createSbtContractClient,
  type MintContractResult,
  type RevokeContractResult,
  type SbtContractClient,
  SbtContractError,
  SBT_RETRY_DELAYS_MS,
} from '../services/sbtContract';
import { assertCidV1, assertUuidV4, computeTokenId, nowSeconds, uuidToHex16 } from '../utils/sbt';

const SHA256_REGEX = /^[0-9a-fA-F]{64}$/;
const MAX_EVENT_REVOKE_BATCH = 50;

const mintSchema = z.object({
  participantId: z.string().min(1, 'participantId is required'),
  walletAddress: z
    .string()
    .trim()
    .regex(/^[CG][A-Z0-9]{55}$/i, 'walletAddress must be a valid Stellar address')
    .optional(),
  eventId: z.string().uuid().optional(),
  metadataCid: z.string().min(5),
  metadataSha256: z.string().regex(SHA256_REGEX, 'metadataSha256 must be a 32-byte hex string'),
  txHash: z.string().min(10).max(128).optional(),
  pinProvider: z.string().max(120).optional(),
  pinRequestId: z.string().max(120).optional(),
});

const revokeIndividualSchema = z.object({
  tokenId: z.string().min(16, 'tokenId is required'),
  participantId: z.string().optional(),
  eventId: z.string().uuid().optional(),
  reason: z.string().min(3).max(1024),
  txHash: z.string().min(10).max(128).optional(),
  scope: z.literal('individual').optional(),
});

const revokeEventSchema = z.object({
  scope: z.literal('event'),
  eventId: z.string().uuid(),
  reason: z.string().min(3).max(1024),
  batchSize: z.number().int().positive().max(MAX_EVENT_REVOKE_BATCH).optional(),
  txHash: z.string().min(10).max(128).optional(),
});

const hasClaimedSchema = z.object({
  eventId: z.string().uuid(),
  participantId: z.string().optional(),
  walletAddress: z.string().optional(),
});

type Deps = {
  storage: IStorage;
  contract?: SbtContractClient;
  adminToken?: string | null;
};

function extractAdminToken(req: Request): string | undefined {
  const header = req.headers['x-admin-token'] ?? req.headers.authorization;
  if (Array.isArray(header)) {
    return header[0]?.startsWith('Bearer ')
      ? header[0].slice(7).trim()
      : header[0]?.trim();
  }
  if (!header) return undefined;
  const value = header.toString();
  return value.startsWith('Bearer ') ? value.slice(7).trim() : value.trim();
}

function ensureAdmin(req: Request, res: Response, adminToken?: string | null): boolean {
  if (!adminToken) {
    return true;
  }
  const token = extractAdminToken(req);
  if (token !== adminToken) {
    res.status(401).json({ error: 'unauthorized' });
    return false;
  }
  return true;
}

async function resolveSbtContractId(storage: IStorage): Promise<string | null> {
  if (process.env.POAP_SBT_CONTRACT_ID) return process.env.POAP_SBT_CONTRACT_ID;
  if (process.env.SBT_CONTRACT_ID) return process.env.SBT_CONTRACT_ID;
  const contracts = await storage.getSystemContracts();
  return contracts?.sbtContractId ?? null;
}

function toIso(ts: Date | string | null | undefined): string | undefined {
  if (!ts) return undefined;
  if (typeof ts === 'string') return ts;
  return ts.toISOString();
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logSbtError(context: string, error: SbtContractError): void {
  console.warn(`[SBT] ${context} on-chain error`, {
    code: error.code,
    message: error.message,
    meta: error.meta,
  });
}

function respondMintError(
  res: Response,
  error: SbtContractError,
  options: { tokenId?: string } = {},
): Response {
  const { tokenId } = options;
  switch (error.code) {
    case 'already_claimed':
      return res.status(409).json({ error: 'token_already_minted', tokenId });
    case 'metadata_invalid':
      return res.status(400).json({ error: 'invalid_metadata_cid' });
    case 'unauthorized':
      return res.status(403).json({ error: 'unauthorized' });
    case 'soroban_unavailable':
    case 'submission_failed':
    case 'not_configured':
      return res.status(503).json({ error: 'soroban_unavailable' });
    case 'soroban_timeout':
      return res.status(504).json({ error: 'soroban_timeout' });
    case 'simulation_failed':
      return res.status(502).json({ error: 'mint_simulation_failed' });
    default:
      return res.status(502).json({ error: 'mint_failed_onchain', details: error.message });
  }
}

function respondRevokeError(res: Response, error: SbtContractError, options: { tokenId?: string } = {}): Response {
  const { tokenId } = options;
  switch (error.code) {
    case 'token_not_found':
      return res.status(404).json({ error: 'token_not_found', tokenId });
    case 'already_revoked':
      return res.status(409).json({ error: 'token_already_revoked', tokenId });
    case 'unauthorized':
      return res.status(403).json({ error: 'unauthorized' });
    case 'soroban_unavailable':
    case 'submission_failed':
    case 'not_configured':
      return res.status(503).json({ error: 'soroban_unavailable' });
    case 'soroban_timeout':
      return res.status(504).json({ error: 'soroban_timeout' });
    case 'simulation_failed':
      return res.status(502).json({ error: 'revoke_simulation_failed' });
    default:
      return res.status(502).json({ error: 'revoke_failed_onchain', details: error.message });
  }
}

function mapSkipReason(error: SbtContractError): string {
  switch (error.code) {
    case 'unauthorized':
      return 'unauthorized';
    case 'soroban_timeout':
      return 'timeout';
    case 'soroban_unavailable':
    case 'submission_failed':
      return 'rpc_unavailable';
    case 'token_not_found':
      return 'token_not_found';
    case 'already_revoked':
      return 'already_revoked';
    default:
      return 'unknown';
  }
}

async function executeWithRetry<T>(operation: () => Promise<T>): Promise<T> {
  let attempt = 0;
  // Allow initial try plus configured retries
  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (!(error instanceof SbtContractError) || !error.isRetryable() || attempt >= SBT_RETRY_DELAYS_MS.length) {
        throw error;
      }
      const delayMs = SBT_RETRY_DELAYS_MS[attempt];
      logSbtError('revoke_retry', error);
      await delay(delayMs);
      attempt += 1;
    }
  }
}

function normaliseContractResult(result: MintContractResult | RevokeContractResult): {
  txHash?: string;
  timestamp: number;
} {
  return {
    txHash: result.txHash,
    timestamp: 'issuedAt' in result ? result.issuedAt : result.revokedAt,
  };
}

export function createSbtRouter(deps: Deps): Router {
  const router = Router();
  const contract = deps.contract ?? createSbtContractClient();
  const adminToken = deps.adminToken ?? null;

  router.post('/mint', async (req, res) => {
    if (!ensureAdmin(req, res, adminToken)) return;

    const parsed = mintSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'invalid_request',
        details: parsed.error.flatten(),
      });
    }

    try {
      const payload = parsed.data;
      const participant = await deps.storage.getParticipant(payload.participantId);
      if (!participant) {
        return res.status(404).json({ error: 'participant_not_found' });
      }

      let walletAddress: string | undefined = participant.walletAddress ?? undefined;
      const fallbackWallet = payload.walletAddress?.trim();
      if (!walletAddress && fallbackWallet) {
        try {
          await deps.storage.updateParticipantWallet(participant.id, fallbackWallet);
          walletAddress = fallbackWallet;
        } catch (updateError) {
          console.error('[SBT] failed to persist fallback wallet', updateError);
        }
      }

      if (!walletAddress) {
        return res.status(400).json({ error: 'participant_missing_wallet' });
      }

      const eventId = payload.eventId ?? participant.eventId;
      if (!eventId) {
        return res.status(400).json({ error: 'event_id_required' });
      }

      assertUuidV4(eventId, 'eventId');
      assertCidV1(payload.metadataCid);

      const contractId = await resolveSbtContractId(deps.storage);
      if (!contractId) {
        return res.status(503).json({ error: 'sbt_contract_unconfigured' });
      }

      const tokenId = computeTokenId(eventId, walletAddress);
      const existing = await deps.storage.findSbtRecordByTokenId(tokenId);
      if (existing && !existing.revokedAt) {
        return res.status(409).json({ error: 'token_already_minted', tokenId });
      }

      let contractResult: MintContractResult;
      try {
        contractResult = await contract.mint({
          eventId,
          ownerAddress: walletAddress,
          metadataCid: payload.metadataCid,
          metadataSha256: payload.metadataSha256,
          expectedTokenId: tokenId,
          contractId,
        });
      } catch (error) {
        if (error instanceof SbtContractError) {
          logSbtError('mint', error);
          return respondMintError(res, error, { tokenId });
        }
        throw error;
      }

      const { timestamp, txHash } = normaliseContractResult(contractResult);
      const mintedAt = new Date((timestamp ?? nowSeconds()) * 1000);

      await deps.storage.upsertIpfsAsset({
        cid: payload.metadataCid,
        sha256: payload.metadataSha256,
        kind: 'nft-metadata',
        pinProvider: payload.pinProvider ?? null,
        pinRequestId: payload.pinRequestId ?? null,
      });

      const record = await deps.storage.createSbtRecord({
        eventParticipantId: participant.id,
        eventId,
        tokenId,
        contractId,
        metadataCid: payload.metadataCid,
        metadataSha256: payload.metadataSha256,
        txHash: payload.txHash ?? txHash ?? null,
        mintedAt,
      });

      console.info('[SBT] mint success', {
        eventId,
        tokenId,
        participantId: participant.id,
        txHash: record.txHash ?? txHash,
      });

      return res.status(201).json({
        success: true,
        tokenId,
        contractId,
        participantId: participant.id,
        eventId,
        metadataCid: record.metadataCid,
        mintedAt: toIso(record.mintedAt),
        txHash: record.txHash ?? txHash,
      });
    } catch (error) {
      console.error('[SBT] mint failed', error);
      return res.status(500).json({
        error: 'mint_failed',
        details: error instanceof Error ? error.message : 'unknown',
      });
    }
  });

  router.post('/revoke', async (req, res) => {
    if (!ensureAdmin(req, res, adminToken)) return;

    const scope = req.body?.scope;
    if (scope === 'event') {
      const parsed = revokeEventSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({
          error: 'invalid_request',
          details: parsed.error.flatten(),
        });
      }

      try {
        const payload = parsed.data;
        const eventId = assertUuidV4(payload.eventId, 'eventId');
        const batchSize = payload.batchSize ?? MAX_EVENT_REVOKE_BATCH;
        const contractId = await resolveSbtContractId(deps.storage);
        if (!contractId) {
          return res.status(503).json({ error: 'sbt_contract_unconfigured' });
        }

        const records = await deps.storage.listActiveSbtRecordsByEvent(eventId, batchSize + 1);
        if (records.length === 0) {
          return res.json({ processed: 0, hasMore: false, revoked: [], skipped: [] });
        }

        const hasMore = records.length > batchSize;
        const batch = hasMore ? records.slice(0, batchSize) : records;

        let processed = 0;
        const revokedResults: Array<{ tokenId: string; revokedAt: string; txHash?: string }> = [];
        const skipped: Array<{ tokenId: string; reason: string }> = [];

        for (const record of batch) {
          processed += 1;
          const participant = await deps.storage.getParticipant(record.eventParticipantId);
          if (!participant?.walletAddress) {
            skipped.push({
              tokenId: record.tokenId,
              reason: 'participant_wallet_missing',
            });
            continue;
          }

          try {
            const contractResult = await executeWithRetry(() =>
              contract.revoke({
                eventId,
                tokenId: record.tokenId,
                ownerAddress: participant.walletAddress!,
                reason: payload.reason,
                contractId,
              }),
            );

            const { timestamp, txHash } = normaliseContractResult(contractResult);
            const revokedAt = new Date((timestamp ?? nowSeconds()) * 1000);

            await deps.storage.markSbtRecordRevoked({
              recordId: record.id,
              revokeReason: payload.reason,
              revokedAt,
              txHash: payload.txHash ?? txHash ?? null,
            });

            revokedResults.push({
              tokenId: record.tokenId,
              revokedAt: revokedAt.toISOString(),
              txHash: payload.txHash ?? txHash ?? undefined,
            });
          } catch (err) {
            if (err instanceof SbtContractError) {
              logSbtError('revoke_event_item', err);
              skipped.push({ tokenId: record.tokenId, reason: mapSkipReason(err) });
            } else {
              console.error('[SBT] revokeEvent item failed', err);
              skipped.push({ tokenId: record.tokenId, reason: 'unknown' });
            }
          }
        }

        console.info('[SBT] revoke event summary', {
          eventId,
          processed,
          revokedCount: revokedResults.length,
          skippedCount: skipped.length,
          hasMore,
        });

        return res.json({
          processed,
          hasMore,
          revoked: revokedResults,
          skipped,
        });
      } catch (error) {
        console.error('[SBT] revoke event failed', error);
        return res.status(500).json({
          error: 'revoke_event_failed',
          details: error instanceof Error ? error.message : 'unknown',
        });
      }
    }

    const parsed = revokeIndividualSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'invalid_request',
        details: parsed.error.flatten(),
      });
    }

    try {
      const payload = parsed.data;
      const record = await deps.storage.findSbtRecordByTokenId(payload.tokenId);
      if (!record) {
        return res.status(404).json({ error: 'token_not_found' });
      }

      if (record.revokedAt) {
        return res.status(409).json({
          error: 'token_already_revoked',
          revokedAt: toIso(record.revokedAt),
        });
      }

      if (payload.eventId && record.eventId !== payload.eventId) {
        return res.status(409).json({ error: 'token_event_mismatch', eventId: record.eventId });
      }

      if (payload.participantId && record.eventParticipantId !== payload.participantId) {
        return res.status(409).json({ error: 'participant_mismatch' });
      }

      const participant = await deps.storage.getParticipant(record.eventParticipantId);
      if (!participant?.walletAddress) {
        return res.status(400).json({ error: 'participant_missing_wallet' });
      }

      const contractId = record.contractId ?? (await resolveSbtContractId(deps.storage));
      if (!contractId) {
        return res.status(503).json({ error: 'sbt_contract_unconfigured' });
      }

      let contractResult: RevokeContractResult;
      try {
        contractResult = await contract.revoke({
          eventId: record.eventId,
          tokenId: record.tokenId,
          ownerAddress: participant.walletAddress,
          reason: payload.reason,
          contractId,
        });
      } catch (error) {
        if (error instanceof SbtContractError) {
          logSbtError('revoke', error);
          return respondRevokeError(res, error, { tokenId: record.tokenId });
        }
        throw error;
      }

      const { timestamp, txHash } = normaliseContractResult(contractResult);
      const revokedAt = new Date((timestamp ?? nowSeconds()) * 1000);

      const updated = await deps.storage.markSbtRecordRevoked({
        recordId: record.id,
        revokeReason: payload.reason,
        revokedAt,
        txHash: payload.txHash ?? txHash ?? null,
      });

      console.info('[SBT] revoke success', {
        tokenId: record.tokenId,
        eventId: record.eventId,
        participantId: participant.id,
        txHash: payload.txHash ?? txHash,
      });

      return res.json({
        success: true,
        tokenId: record.tokenId,
        revokedAt: toIso(updated?.revokedAt ?? revokedAt),
        txHash: payload.txHash ?? txHash ?? undefined,
      });
    } catch (error) {
      console.error('[SBT] revoke individual failed', error);
      return res.status(500).json({
        error: 'revoke_failed',
        details: error instanceof Error ? error.message : 'unknown',
      });
    }
  });

  router.get('/has-claimed', async (req, res) => {
    const parsed = hasClaimedSchema.safeParse(req.query ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'invalid_request',
        details: parsed.error.flatten(),
      });
    }

    const payload = parsed.data;

    if (!payload.participantId && !payload.walletAddress) {
      return res.status(400).json({ error: 'participantId_or_walletAddress_required' });
    }

    try {
      const eventId = assertUuidV4(payload.eventId, 'eventId');

      let participant: any | undefined;
      if (payload.participantId) {
        participant = await deps.storage.getParticipant(payload.participantId);
        if (!participant) {
          return res.status(404).json({ error: 'participant_not_found' });
        }
        if (participant.eventId !== eventId) {
          return res.status(409).json({ error: 'participant_event_mismatch', participantEventId: participant.eventId });
        }
      } else if (payload.walletAddress) {
        participant = await deps.storage.getParticipantByWalletAddress(payload.walletAddress, eventId);
        if (!participant) {
          return res.json({ claimed: false, reason: 'wallet_not_registered' });
        }
      }

      if (!participant) {
        return res.json({ claimed: false });
      }

      const activeRecord = await deps.storage.findActiveSbtRecordByParticipant(participant.id);
      if (activeRecord && activeRecord.eventId === eventId) {
        return res.json({
          claimed: true,
          tokenId: activeRecord.tokenId,
          mintedAt: toIso(activeRecord.mintedAt),
          participantId: participant.id,
        });
      }

      const latestRecord = await deps.storage.findLatestSbtRecordByParticipant(participant.id, eventId);
      if (latestRecord) {
        return res.json({
          claimed: false,
          participantId: participant.id,
          tokenId: latestRecord.tokenId,
          revokedAt: toIso(latestRecord.revokedAt),
          reason: latestRecord.revokedAt ? 'revoked' : 'not_active',
        });
      }

      return res.json({ claimed: false, participantId: participant.id });
    } catch (error) {
      console.error('[SBT] has-claimed failed', error);
      return res.status(500).json({
        error: 'has_claimed_failed',
        details: error instanceof Error ? error.message : 'unknown',
      });
    }
  });

  // 追加: 証明参照（オンチェーンAPI get_proof に合わせた薄いHTTPラッパ）
  router.get('/proof', async (req, res) => {
    const eventId = (req.query.eventId as string) || '';
    const owner = (req.query.owner as string) || (req.query.walletAddress as string) || '';
    try {
      const uuid = assertUuidV4(eventId, 'eventId');
      if (!owner) return res.status(400).json({ error: 'owner_required' });

      // まずはストレージから照会（同期済みなら高速）
      const participant = await deps.storage.getParticipantByWalletAddress(owner, uuid);
      if (participant) {
        const active = await deps.storage.findActiveSbtRecordByParticipant(participant.id);
        if (active && active.eventId === uuid) {
          return res.json({
            tokenId: active.tokenId,
            metadataCid: active.metadataCid,
            issuedAt: Math.floor((active.mintedAt?.getTime?.() ?? Date.now()) / 1000),
            revoked: false,
          });
        }
      }

      // 同期されていない場合は on-chain の get_proof を利用（実装はサービス層、今はモック）
      const eventIdHex = uuidToHex16(uuid);
      const onchain = await contract.getProof(eventIdHex, owner);
      return res.json(onchain);
    } catch (error) {
      console.error('[SBT] get proof failed', error);
      return res.status(400).json({ error: 'invalid_request' });
    }
  });

  return router;
}
