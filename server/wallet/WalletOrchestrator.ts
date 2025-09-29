import { createHash } from "node:crypto";
import { db } from "../db";
import * as schema from "@shared/schema";
import { eventParticipants, contractWallets } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { storage } from "../storage";
import { passkeyFactoryService } from "../services/passkeyFactoryService";
import { Keypair } from "@stellar/stellar-sdk";
import { basicNodeSigner } from "@stellar/stellar-sdk/minimal/contract";
import { decodeCredentialPublicKey } from "@simplewebauthn/server/helpers";
import { Client as PasskeySmartWalletClient } from 'passkey-kit-sdk';

type SignerExpiration = readonly [number?];
type SignerLimits = readonly [unknown?];

const PERSISTENT_STORAGE = { tag: 'Persistent', values: undefined } as const;

function decodeBase64Url(input: string): Buffer {
  let normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4;
  if (padding) {
    normalized = normalized.padEnd(normalized.length + (4 - padding), '=');
  }
  return Buffer.from(normalized, 'base64');
}

function normalizeSecp256r1PublicKey(publicKeyB64: string): Buffer {
  const raw = Buffer.from(publicKeyB64, 'base64');
  if (raw.length === 65 && raw[0] === 0x04) {
    return raw;
  }

  try {
    const coseKey = decodeCredentialPublicKey(raw);
    if (coseKey instanceof Map) {
      const x = Buffer.from(coseKey.get(-2) ?? []);
      const y = Buffer.from(coseKey.get(-3) ?? []);
      if (x.length === 32 && y.length === 32) {
        return Buffer.concat([Buffer.from([0x04]), x, y]);
      }
    }
  } catch (error) {
    console.error('Failed to normalize COSE public key', error);
  }

  throw new Error('Unsupported passkey public key format: expected uncompressed secp256r1 key');
}

export interface CreateWalletInput {
  userId: string;
  credentialId: string;
  publicKey: string;
  rpId: string;
  origin: string;
}

export interface WalletResult {
  contractId?: string;
  walletState: 'pending' | 'ready' | 'failed';
  walletVersion?: string;
  codeHash?: string;
  lastVerifiedAt?: Date;
}

/**
 * Computes SHA-256 hash of credential ID for deterministic wallet mapping
 */
export function computePasskeyIdHash(credentialId: string): string {
  return createHash('sha256').update(credentialId).digest('hex');
}

/**
 * Computes salt for deterministic deployment
 * salt = sha256("pw:" || rp_id || ":" || user_id || ":" || network_passphrase)
 */
export function computeSalt(rpId: string, userId: string): string {
  const networkPassphrase = process.env.KAS_NETWORK || 'testnet';
  const saltInput = `pw:${rpId}:${userId}:${networkPassphrase}`;
  return createHash('sha256').update(saltInput).digest('hex');
}

/**
 * Orchestrates deterministic wallet creation with database-level locking
 * Ensures idempotent and concurrent-safe wallet deployment
 */
export class WalletOrchestrator {
  /**
   * Creates or reuses a wallet for the given passkey credentials
   * Uses SELECT FOR UPDATE SKIP LOCKED to prevent concurrent deployments
   */
  async createOrReuseWallet(input: CreateWalletInput): Promise<WalletResult> {
    const factoryConfig = passkeyFactoryService.getConfig();
    const passkeyIdHash = computePasskeyIdHash(input.credentialId);
    const salt = computeSalt(input.rpId, input.userId);

    // Get default event ID (we'll use this for event participants)
    const defaultEventId = await this.getDefaultEventId();

    // Find existing participant for this passkey hash
    const [existingParticipant] = await db
      .select()
      .from(eventParticipants)
      .where(
        and(
          eq(eventParticipants.passkeyIdHash, passkeyIdHash),
          eq(eventParticipants.network, 'testnet'), // For now, assume testnet
          eq(eventParticipants.eventId, defaultEventId)
        )
      )
      .limit(1);

    if (existingParticipant && existingParticipant.walletState === 'ready') {
      // Return existing wallet if already ready
      return {
        contractId: existingParticipant.contractId || factoryConfig.smartWalletContractId,
        walletState: existingParticipant.walletState,
        walletVersion: existingParticipant.walletVersion || undefined,
        codeHash: existingParticipant.codeHash || factoryConfig.smartWalletWasmHash || undefined,
        lastVerifiedAt: existingParticipant.lastVerifiedAt || undefined,
      };
    }

    // Use database-level locking to prevent concurrent deployments
    // SELECT FOR UPDATE SKIP LOCKED ensures only one process can handle this passkey at a time
    const [lockedParticipant] = await db
      .select()
      .from(eventParticipants)
      .where(
        and(
          eq(eventParticipants.passkeyIdHash, passkeyIdHash),
          eq(eventParticipants.network, 'testnet'),
          eq(eventParticipants.eventId, defaultEventId)
        )
      )
      .for('update', { skipLocked: true })
      .limit(1);

    if (!lockedParticipant) {
      // No participant found, create new one
      const [newParticipant] = await db
        .insert(eventParticipants)
        .values({
          eventId: defaultEventId,
          userId: input.userId,
          contractId: null, // Will be set after deployment
          passkeyIdHash,
          walletState: 'pending',
          walletVersion: null,
          codeHash: null,
          rpId: input.rpId,
          origin: input.origin,
          lastVerifiedAt: null,
          questProgress: {},
          kasBalanceSnapshot: '0',
          sbtStatus: 'none',
        })
        .returning();

      return this.deployAndVerifyWallet(newParticipant.id, input, salt, factoryConfig);
    }

    // Check if already in progress or completed
    if (lockedParticipant.walletState === 'pending') {
      // Return pending state - client should poll
      return { walletState: 'pending' };
    }

    if (lockedParticipant.walletState === 'ready') {
      return {
        contractId: lockedParticipant.contractId || factoryConfig.smartWalletContractId,
        walletState: lockedParticipant.walletState,
        walletVersion: lockedParticipant.walletVersion || undefined,
        codeHash: lockedParticipant.codeHash || factoryConfig.smartWalletWasmHash || undefined,
        lastVerifiedAt: lockedParticipant.lastVerifiedAt || undefined,
      };
    }

    // Failed state - retry allowed
    return {
      walletState: lockedParticipant.walletState,
      walletVersion: lockedParticipant.walletVersion || undefined,
      codeHash: lockedParticipant.codeHash || undefined,
      lastVerifiedAt: lockedParticipant.lastVerifiedAt || undefined,
    };
  }

  private async getDefaultEventId(): Promise<string> {
    if (process.env.DEFAULT_EVENT_ID) return process.env.DEFAULT_EVENT_ID;
    const [event] = await db.select().from(schema.events).limit(1);
    if (!event) {
      throw new Error("No events found. Set DEFAULT_EVENT_ID or seed an event first.");
    }
    return event.id;
  }

  private async deployAndVerifyWallet(
    participantId: string,
    input: CreateWalletInput,
    salt: string,
    factoryConfig = passkeyFactoryService.getConfig()
  ): Promise<WalletResult> {
    const deployerSecret = process.env.PASSKEY_FACTORY_DEPLOYER_SECRET;
    if (!deployerSecret) {
      throw new Error('PASSKEY_FACTORY_DEPLOYER_SECRET is not configured; cannot deploy smart wallet');
    }

    if (!factoryConfig.smartWalletWasmHash) {
      throw new Error('PASSKEY_SMART_WALLET_WASM_HASH is not configured; cannot deploy smart wallet');
    }

    const deployerKeypair = Keypair.fromSecret(deployerSecret);
    const deployerPublicKey =
      process.env.PASSKEY_FACTORY_DEPLOYER_PUBLIC_KEY || deployerKeypair.publicKey();

    try {
      const credentialId = decodeBase64Url(input.credentialId);
      const signerPublicKey = normalizeSecp256r1PublicKey(input.publicKey);

      const signer = {
        tag: 'Secp256r1' as const,
        values: [
          credentialId,
          signerPublicKey,
          [undefined] as SignerExpiration,
          [undefined] as SignerLimits,
          PERSISTENT_STORAGE,
        ],
      };

      const signerHelpers = basicNodeSigner(deployerKeypair, factoryConfig.networkPassphrase);

      const assembledTx = await PasskeySmartWalletClient.deploy(
        { signer },
        {
          rpcUrl: factoryConfig.rpcUrl,
          networkPassphrase: factoryConfig.networkPassphrase,
          wasmHash: factoryConfig.smartWalletWasmHash,
          publicKey: deployerPublicKey,
          signTransaction: signerHelpers.signTransaction,
          signAuthEntry: signerHelpers.signAuthEntry,
          salt: Buffer.from(salt, 'hex'),
          format: 'hex',
          timeoutInSeconds: Number(process.env.PASSKEY_FACTORY_DEPLOY_TIMEOUT ?? 30),
        },
      );

      await assembledTx.signAndSend();
      const walletClient = assembledTx.result;
      const contractId = walletClient?.options?.contractId;
      if (!contractId) {
        throw new Error('Passkey smart wallet deployment succeeded but contractId was not returned');
      }

      const walletVersion = process.env.PASSKEY_SMART_WALLET_VERSION || '1.0.0';
      const codeHash = factoryConfig.smartWalletWasmHash;
      const lastVerifiedAt = new Date();

      const [epRow] = await db
        .select()
        .from(eventParticipants)
        .where(eq(eventParticipants.id, participantId))
        .limit(1);

      let contractWalletId = epRow?.contractWalletId ?? null;
      if (!contractWalletId && epRow) {
        const [walletRow] = await db
          .insert(contractWallets)
          .values({
            userId: epRow.userId,
            address: contractId,
            factoryContractId: factoryConfig.factoryContractId || factoryConfig.smartWalletContractId,
          })
          .onConflictDoUpdate({
            target: contractWallets.userId,
            set: {
              address: contractId,
              factoryContractId: factoryConfig.factoryContractId || factoryConfig.smartWalletContractId,
            },
          })
          .returning();
        contractWalletId = walletRow?.id ?? null;
      } else if (contractWalletId) {
        await db
          .update(contractWallets)
          .set({ address: contractId })
          .where(eq(contractWallets.id, contractWalletId));
      }

      const participantUpdate: Partial<typeof eventParticipants.$inferInsert> = {
        contractId,
        walletState: 'ready',
        walletVersion,
        codeHash,
        lastVerifiedAt,
        updatedAt: new Date(),
      };
      if (contractWalletId) {
        participantUpdate.contractWalletId = contractWalletId;
      }

      await db
        .update(eventParticipants)
        .set(participantUpdate)
        .where(eq(eventParticipants.id, participantId));

      try {
        await storage.updateParticipantWallet(participantId, contractId, input.credentialId, input.publicKey);
      } catch (updateError) {
        console.warn('Failed to update participant wallet address', updateError);
      }

      try {
        const { writeDeploySummary } = await import('./deploySummary');
        await writeDeploySummary({
          codeHash,
          walletVersion,
          cli: 'stellar-sdk',
          signerPublicKey: deployerPublicKey,
          createdAt: new Date().toISOString(),
        });
      } catch (e) {
        console.warn('Failed to write deploy summary:', (e as Error)?.message ?? e);
      }

      return {
        contractId,
        walletState: 'ready',
        walletVersion,
        codeHash,
        lastVerifiedAt,
      };
    } catch (error) {
      console.error('Wallet deployment failed:', error);

      await db
        .update(eventParticipants)
        .set({
          walletState: 'failed' as const,
          updatedAt: new Date(),
        })
        .where(eq(eventParticipants.id, participantId));

      return {
        walletState: 'failed',
      };
    }
  }
}

// Export singleton instance
export const walletOrchestrator = new WalletOrchestrator();
