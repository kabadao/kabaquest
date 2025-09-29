import type { IStorage } from "../storage";
import {
  createKasContractClient,
  getKasClientMode,
  type KasContractClient,
  KasTransferError,
} from "./kasContract";
import { getTokenReturnAdminAddress, getTokenReturnConfig } from "../config";
import BigNumber from "bignumber.js";

const TOKEN_RETURN_DEBUG = process.env.TOKEN_RETURN_DEBUG === "true";
const debugLog = (...args: unknown[]) => {
  if (TOKEN_RETURN_DEBUG) {
    console.debug("[token-return][debug]", ...args);
  }
};

function sanitizeMetadata(details: unknown): string | undefined {
  if (details === undefined || details === null) return undefined;
  try {
    const serialized = JSON.stringify(details);
    return serialized.length > 6000 ? `${serialized.slice(0, 6000)}…` : serialized;
  } catch {
    return undefined;
  }
}

function extractRpcHash(source: unknown): string | undefined {
  if (!source || typeof source !== 'object') return undefined;
  const obj = source as Record<string, unknown>;
  if (typeof obj.txHash === 'string') return obj.txHash;
  if (typeof obj.rpcHash === 'string') return obj.rpcHash;
  const result = obj.result as Record<string, unknown> | undefined;
  if (result) {
    if (typeof result.rpcHash === 'string') return result.rpcHash;
    if (typeof result.txHash === 'string') return result.txHash;
  }
  const raw = obj.raw as Record<string, unknown> | undefined;
  if (raw) {
    const send = raw.sendTransaction as Record<string, unknown> | undefined;
    if (send && typeof send.hash === 'string') return send.hash;
    const getTx = raw.getTransaction as Record<string, unknown> | undefined;
    if (getTx) {
      if (typeof getTx.txHash === 'string') return getTx.txHash;
      if (typeof getTx.hash === 'string') return getTx.hash;
    }
  }
  return undefined;
}

function inferFailureMode(error: KasTransferError): string {
  if (error.code?.startsWith('soroban_')) return 'rpc';
  if (error.code?.startsWith('launchtube_')) return 'launchtube';
  if (error.code === 'submission_failed') {
    if (error.details && typeof error.details === 'object') {
      const details = error.details as Record<string, unknown>;
      if ('raw' in details) return 'rpc';
    }
  }
  const mode = getKasClientMode();
  if (mode === 'rpc' || mode === 'launchtube') return mode;
  return 'mock';
}

export type TokenReturnServiceDeps = {
  storage: IStorage;
  kasContract?: KasContractClient;
};

export class TokenReturnService {
  private readonly storage: IStorage;
  private readonly kasContract: KasContractClient;

  constructor({ storage, kasContract }: TokenReturnServiceDeps) {
    this.storage = storage;
    this.kasContract = kasContract ?? createKasContractClient();
  }

  async getBalance(participantId: string) {
    debugLog("getBalance:start", { participantId });
    const participant = await this.storage.getParticipant(participantId);
    if (!participant || !participant.walletAddress) {
      debugLog("getBalance:missing-participant", {
        hasParticipant: Boolean(participant),
        hasWalletAddress: Boolean(participant?.walletAddress),
      });
      throw new Error("participant_wallet_missing");
    }

    const config = getTokenReturnConfig();
    const latest = await this.storage.getLatestReturnTransaction(participantId);

    let balanceKas = participant.kasBalanceSnapshot?.toString() ?? "0";
    try {
      const transactions = await this.storage.getTransactionsByParticipant(participantId);
      if (transactions?.length) {
       const confirmed = transactions.filter(
          (tx) => (tx.status ?? '').toString() === 'confirmed' && (tx.assetCode ?? 'KAS') === 'KAS',
        );
        const kasTreasury = process.env.KAS_TREASURY_ADDRESS;
        const net = confirmed.reduce((acc, tx) => {
          const amount = new BigNumber(tx.amount ?? '0');
          if (!amount.isFinite()) return acc;
          if (kasTreasury && tx.fromAddress === kasTreasury && tx.toAddress === participant.walletAddress) {
            return acc.plus(amount);
          }
          if (tx.fromAddress === participant.walletAddress) {
            return acc.minus(amount);
          }
          return acc;
        }, new BigNumber(0));
        if (net.isFinite() && net.gte(0)) {
          balanceKas = net.decimalPlaces(7, BigNumber.ROUND_FLOOR).toFixed(7);
        }
      }
      debugLog("getBalance:computed-balance", {
        participantId,
        balanceKas,
      });
    } catch (error) {
      console.warn('[token-return] failed to compute balance from transactions; falling back to snapshot', error);
    }

    const tokenContractId = process.env.KAS_CONTRACT_ID;
    if (!tokenContractId) {
      throw new Error('KAS_CONTRACT_ID is not configured');
    }

    const sponsorAddress = process.env.KAS_CALLER_ADDRESS;
    if (!sponsorAddress) {
      throw new Error('KAS_CALLER_ADDRESS is not configured');
    }

    return {
      walletAddress: participant.walletAddress,
      minimumAmountKas: config.minimumAmountKas,
      adminAddress: config.adminReturnAddress,
      tokenContractId,
      sponsorAddress,
      balanceKas,
      lastReturn: latest
        ? {
            id: latest.id,
            amountKas: latest.amount,
            status: latest.status,
            txHash: latest.transactionHash,
            createdAt: latest.createdAt,
          }
        : null,
    };
  }

  async transfer(input: {
    participantId: string;
    amountKas: string;
    memo?: string | null;
    signedXdr?: string;
    signedInvocation?: Record<string, unknown> | null;
  }) {
    debugLog("transfer:start", { participantId: input.participantId, amountKas: input.amountKas });
    const config = getTokenReturnConfig();
    const adminAddress = getTokenReturnAdminAddress();

    const { participant, wallet } = await this.getParticipantWallet(input.participantId);

    const amountBn = new BigNumber(input.amountKas);
    const minBn = new BigNumber(config.minimumAmountKas);
    if (!amountBn.isFinite() || amountBn.lte(0)) {
      throw new Error("invalid_amount");
    }
    if (amountBn.lt(minBn)) {
      throw new Error("amount_below_minimum");
    }

    const clientMode = getKasClientMode();
    if (clientMode === 'rpc' && !input.signedInvocation) {
      throw new Error('signed_invocation_required');
    }
    if (clientMode === 'launchtube' && !input.signedXdr) {
      throw new Error('signed_xdr_required');
    }

    let transferResult;
    try {
      if (TOKEN_RETURN_DEBUG) {
        if (input.signedInvocation) {
          debugLog('transfer:signed-invocation', input.signedInvocation);
        } else if (input.signedXdr) {
          debugLog('transfer:signed-xdr', input.signedXdr);
        }
      }
      transferResult = await this.kasContract.transferFromWallet({
        fromContractId: wallet.contractId,
        toAddress: adminAddress,
        amountKas: amountBn.toFixed(7),
        memo: input.memo ?? null,
        signedXdr: input.signedXdr,
        signedInvocation: input.signedInvocation ?? null,
      });
    } catch (error) {
      if (error instanceof KasTransferError) {
        const metadata: Record<string, unknown> = {
          mode: inferFailureMode(error),
          status: 'failed',
          errorCode: error.code,
          message: error.message,
        };
        const rpcHash = extractRpcHash(error.details);
        if (rpcHash) metadata.rpcHash = rpcHash;
        const details = sanitizeMetadata(error.details);
        if (details) metadata.rawResponse = details;
        if (input.signedInvocation) {
          metadata.signedInvocation = sanitizeMetadata(input.signedInvocation);
        }

        if (TOKEN_RETURN_DEBUG) {
          console.error('[token-return][debug] transfer failure', {
            code: error.code,
            message: error.message,
            mode: metadata.mode,
            rpcHash,
            details: error.details,
          });
        }

        await this.storage.createReturnTransaction({
          participantId: participant.id,
          fromAddress: participant.walletAddress,
          toAddress: adminAddress,
          amount: amountBn.toFixed(7),
          transactionHash: `FAIL-${Date.now()}`,
          status: 'failed',
          memo: input.memo ?? null,
          metadata,
        });

        throw new Error(error.code || 'transfer_failed');
      }
      throw error;
    }

    const record = await this.storage.createReturnTransaction({
      participantId: participant.id,
      fromAddress: participant.walletAddress,
      toAddress: adminAddress,
      amount: transferResult.amount,
      transactionHash: transferResult.txHash,
      status: "confirmed",
      memo: input.memo ?? null,
      metadata: {
        kasTimestamp: transferResult.timestamp,
        status: 'success',
        ...(transferResult.mode ? { mode: transferResult.mode } : {}),
        ...(transferResult.ledger !== undefined && transferResult.ledger !== null
          ? { ledger: transferResult.ledger }
          : {}),
        ...(transferResult.rawResponse
          ? { rpcHash: extractRpcHash(transferResult.rawResponse) }
          : {}),
        ...(transferResult.rawResponse
          ? { rawResponse: sanitizeMetadata(transferResult.rawResponse) }
          : {}),
        ...(input.signedInvocation
          ? { signedInvocation: sanitizeMetadata(input.signedInvocation) }
          : {}),
      },
    });

    const updatedParticipant = await this.storage.updateParticipantProgress(participant.id, {
      ...(participant.questProgress ?? {}),
      quest5_tokens_sent: true,
    });

    return {
      participant: updatedParticipant ?? participant,
      transaction: record,
    };
  }

  async listHistory(participantId: string, limit = 10) {
    const rows = await this.storage.listReturnTransactionsByParticipant(participantId, limit);
    return rows.map((row) => ({
      id: row.id,
      amountKas: row.amount,
      status: row.status,
      txHash: row.transactionHash,
      createdAt: row.createdAt,
      metadata: row.metadata,
    }));
  }

  private async getParticipantWallet(participantId: string) {
    debugLog("getParticipantWallet:start", { participantId });
    const participant = await this.storage.getParticipant(participantId);
    if (!participant || !participant.walletAddress || !participant.contractId) {
      debugLog("getParticipantWallet:missing-fields", {
        hasParticipant: Boolean(participant),
        hasWalletAddress: Boolean(participant?.walletAddress),
        hasContractId: Boolean(participant?.contractId),
      });
      throw new Error("participant_wallet_missing");
    }

    if (participant.walletState && participant.walletState !== "ready") {
      debugLog("getParticipantWallet:not-ready", {
        walletState: participant.walletState,
        hasContractId: Boolean(participant.contractId),
      });
      throw new Error("wallet_not_ready");
    }

    debugLog("getParticipantWallet:success", {
      participantId,
      contractId: participant.contractId,
    });

    return {
      participant,
      wallet: {
        contractId: participant.contractId,
        walletState: participant.walletState ?? "ready",
      },
    };
  }
}

export function createTokenReturnService(deps: TokenReturnServiceDeps) {
  return new TokenReturnService(deps);
}
