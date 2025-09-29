import * as schema from "@shared/schema";
import { db } from "./db";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import BigNumber from "bignumber.js";

// modify the interface with any CRUD methods
// you might need

export interface IStorage {
  // Participant operations (normalized: users, contract_wallets, event_participants)
  getParticipant(id: string): Promise<any | undefined>;
  getParticipantByEmail(email: string): Promise<any | undefined>;
  getParticipantByWalletAddress(address: string, eventId?: string): Promise<any | undefined>;
  getParticipantByUserId(userId: string): Promise<any | undefined>;
  createParticipant(participant: {
    email: string;
    walletAddress: string;
    contractId?: string | null;
    passkeyCredentialId: string;
    passkeyPublicKey: string;
    questProgress: any;
  }): Promise<any>;
  updateParticipantProgress(id: string, progress: any): Promise<any | undefined>;
  updateParticipantWallet(id: string, walletAddress: string, credentialId?: string, publicKey?: string): Promise<any | undefined>;

  // Passkey operations
  getUserPasskeyByCredentialId(credentialId: string): Promise<schema.UserPasskey | undefined>;
  getUserPasskeysByUserId(userId: string): Promise<schema.UserPasskey[]>;
  createUserPasskey(input: { userId: string; credentialId: string; publicKey: string; counter: number; deviceInfo?: any; label?: string }): Promise<schema.UserPasskey>;
  updateUserPasskeyUsage(input: { credentialId: string; counter?: number }): Promise<void>;

  // System contract operations
  getSystemContracts(): Promise<typeof schema.systemContracts.$inferSelect | undefined>;
  upsertPasskeyContracts(input: {
    factoryId: string;
    registryId: string;
    policyId: string;
    kasContractId?: string | null;
    sbtContractId?: string | null;
  }): Promise<typeof schema.systemContracts.$inferSelect>;

  // Passkey event logs
  logPasskeyEvent(input: { userId: string; eventType: 'register' | 'authenticate'; credentialId: string; result: 'success' | 'failure'; errorCode?: string | null; deviceInfo?: any; schemaVersion?: string; ipHash?: string | null; uaHash?: string | null; exitCode?: string | null; retryable?: boolean | null; healthReason?: 'view_missing' | 'auth_fail' | 'rpc_error' | null; }): Promise<schema.PasskeyEvent>;

  updateUserLastLogin(userId: string, lastLoginAt?: Date): Promise<void>;

  // Email update
  updateParticipantEmail(id: string, email: string): Promise<any | undefined>;

  // NFT (SBT) operations
  createNftRecord(nft: {
    participantId: string;
    tokenId: string;
    contractAddress: string;
    metadata: any;
    transactionHash: string;
  }): Promise<any>;
  getNftsByParticipant(participantId: string): Promise<any[]>;

  // Transaction operations
  createTransaction(transaction: {
    participantId: string;
    fromAddress: string;
    toAddress: string;
    amount: string;
    transactionHash: string;
    status: string;
    type?: 'faucet' | 'return' | 'sbt' | 'quest' | 'other';
    assetCode?: string;
    memo?: string | null;
    metadata?: Record<string, unknown> | null;
  }): Promise<any>;
  createReturnTransaction(input: {
    participantId: string;
    fromAddress: string;
    toAddress: string;
    amount: string;
    transactionHash: string;
    status: 'pending' | 'confirmed' | 'failed';
    memo?: string | null;
    metadata?: Record<string, unknown> | null;
  }): Promise<any>;
  getTransactionsByParticipant(participantId: string): Promise<any[]>;
  listReturnTransactionsByParticipant(participantId: string, limit?: number): Promise<any[]>;
  listReturnTransactions(limit?: number): Promise<any[]>;
  getLatestReturnTransaction(participantId: string): Promise<any | undefined>;
  updateTransactionStatus(id: string, status: string, hash?: string): Promise<any | undefined>;

  // KAS faucet logs
  createKasFaucetLog(input: {
    eventParticipantId: string;
    amount: string; // KAS units (scale 7)
    txHash: string;
    status?: 'pending' | 'confirmed' | 'failed';
    cooldownUntil?: Date | null;
    staffId?: string | null;
    staffIpHash?: string | null;
    staffUaHash?: string | null;
  }): Promise<typeof schema.kasFaucetLogs.$inferSelect>;

  listKasFaucetLogs(limit?: number): Promise<
    Array<{
      id: string;
      eventParticipantId: string;
      amount: string;
      txHash: string;
      status: 'pending' | 'confirmed' | 'failed';
      createdAt: Date;
    }>
  >;

  // SBT records
  findSbtRecordByTokenId(tokenId: string): Promise<typeof schema.sbtRecords.$inferSelect | undefined>;
  findActiveSbtRecordByParticipant(participantId: string): Promise<typeof schema.sbtRecords.$inferSelect | undefined>;
  listActiveSbtRecordsByEvent(eventId: string, limit: number): Promise<typeof schema.sbtRecords.$inferSelect[]>;
  findLatestSbtRecordByParticipant(participantId: string, eventId: string): Promise<typeof schema.sbtRecords.$inferSelect | undefined>;
  createSbtRecord(input: {
    eventParticipantId: string;
    eventId: string;
    tokenId: string;
    contractId: string;
    metadataCid: string;
    metadataSha256: string;
    txHash?: string | null;
    mintedAt?: Date;
  }): Promise<typeof schema.sbtRecords.$inferSelect>;
  markSbtRecordRevoked(input: {
    recordId: string;
    revokeReason: string;
    revokedAt: Date;
    txHash?: string | null;
  }): Promise<typeof schema.sbtRecords.$inferSelect | undefined>;
  updateParticipantSbtStatus(eventParticipantId: string, status: 'none' | 'minted' | 'revoked'): Promise<void>;
  upsertIpfsAsset(input: {
    cid: string;
    sha256: string;
    kind?: 'nft-metadata' | 'nft-image' | 'document';
    pinProvider?: string | null;
    pinRequestId?: string | null;
    pinnedAt?: Date | null;
  }): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  private async getDefaultEventId(): Promise<string> {
    if (process.env.DEFAULT_EVENT_ID) return process.env.DEFAULT_EVENT_ID;
    const rows = await db.select().from(schema.events).limit(1);
    if (rows.length === 0) {
      throw new Error("No events found. Set DEFAULT_EVENT_ID or seed an event first.");
    }
    return rows[0].id as string;
  }

  private async assembleParticipant(ep: any): Promise<any> {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, ep.userId));
    let walletAddress: string | undefined;
    if (ep.contractWalletId) {
      const [cw] = await db
        .select()
        .from(schema.contractWallets)
        .where(eq(schema.contractWallets.id, ep.contractWalletId));
      walletAddress = cw?.address;
    }

    const [activePasskey] = await db
      .select({
        credentialId: schema.userPasskeys.credentialId,
        publicKey: schema.userPasskeys.publicKey,
      })
      .from(schema.userPasskeys)
      .where(
        and(
          eq(schema.userPasskeys.userId, ep.userId),
          isNull(schema.userPasskeys.revokedAt),
        ),
      )
      .orderBy(desc(schema.userPasskeys.lastUsedAt), desc(schema.userPasskeys.createdAt))
      .limit(1);

    return {
      id: ep.id,
      userId: ep.userId,
      eventId: ep.eventId,
      contractWalletId: ep.contractWalletId,
      contractId: ep.contractId,
      walletState: ep.walletState,
      walletVersion: ep.walletVersion,
      email: user?.email ?? null,
      displayName: user?.displayName ?? null,
      walletAddress,
      questProgress: ep.questProgress,
      rpId: ep.rpId,
      origin: ep.origin,
      kasBalanceSnapshot: ep.kasBalanceSnapshot,
      passkeyCredentialId: activePasskey?.credentialId ?? null,
      passkeyPublicKey: activePasskey?.publicKey ?? null,
    };
  }

  async getParticipant(id: string): Promise<any | undefined> {
    const [ep] = await db
      .select()
      .from(schema.eventParticipants)
      .where(eq(schema.eventParticipants.id, id));
    if (!ep) return undefined;
    return this.assembleParticipant(ep);
  }

  async getParticipantByEmail(email: string): Promise<any | undefined> {
    const defaultEventId = await this.getDefaultEventId();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    if (!user) return undefined;
    const [ep] = await db
      .select()
      .from(schema.eventParticipants)
      .where(and(eq(schema.eventParticipants.userId, user.id), eq(schema.eventParticipants.eventId, defaultEventId)));
    if (!ep) return undefined;
    return this.assembleParticipant(ep);
  }

  async getParticipantByUserId(userId: string): Promise<any | undefined> {
    const defaultEventId = await this.getDefaultEventId();
    const [ep] = await db
      .select()
      .from(schema.eventParticipants)
      .where(and(eq(schema.eventParticipants.userId, userId), eq(schema.eventParticipants.eventId, defaultEventId)))
      .limit(1);
    if (!ep) return undefined;
    return this.assembleParticipant(ep);
  }

  async getParticipantByWalletAddress(address: string, eventId?: string): Promise<any | undefined> {
    const [wallet] = await db
      .select()
      .from(schema.contractWallets)
      .where(eq(schema.contractWallets.address, address));
    if (!wallet) return undefined;

    const clauses = [eq(schema.eventParticipants.contractWalletId, wallet.id)];
    if (eventId) {
      clauses.push(eq(schema.eventParticipants.eventId, eventId));
    }

    const [ep] = await db
      .select()
      .from(schema.eventParticipants)
      .where(clauses.length === 1 ? clauses[0]! : and(...clauses))
      .orderBy(desc(schema.eventParticipants.createdAt))
      .limit(1);
    if (!ep) return undefined;
    return this.assembleParticipant(ep);
  }

  async createParticipant(input: {
    email: string;
    walletAddress: string;
    contractId?: string | null;
    passkeyCredentialId: string;
    passkeyPublicKey: string;
    questProgress: any;
  }): Promise<any> {
    const defaultEventId = await this.getDefaultEventId();
    // upsert user by email (very simple)
    let [user] = await db.select().from(schema.users).where(eq(schema.users.email, input.email));
    if (!user) {
      [user] = await db
        .insert(schema.users)
        .values({ email: input.email, displayName: input.email.split("@")[0] || "User" })
        .returning();
    }

    // get or create contract wallet (unique per user)
    const factoryId = process.env.PASSKEY_FACTORY_CONTRACT_ID || "UNKNOWN";
    let [existingWallet] = await db
      .select()
      .from(schema.contractWallets)
      .where(eq(schema.contractWallets.userId, user.id))
      .limit(1);

    if (!existingWallet) {
      const insertedWallet = await db
        .insert(schema.contractWallets)
        .values({ userId: user.id, address: input.walletAddress, factoryContractId: factoryId })
        .onConflictDoNothing({ target: schema.contractWallets.userId })
        .returning();

      existingWallet = insertedWallet[0];
      if (!existingWallet) {
        // conflict happened: fetch the existing one
        [existingWallet] = await db
          .select()
          .from(schema.contractWallets)
          .where(eq(schema.contractWallets.userId, user.id))
          .limit(1);
      }
    } else if (input.walletAddress && existingWallet.address !== input.walletAddress) {
      await db
        .update(schema.contractWallets)
        .set({ address: input.walletAddress })
        .where(eq(schema.contractWallets.id, existingWallet.id));
      existingWallet.address = input.walletAddress;
    }

    // get existing event participant first (unique: event_id + user_id)
    const [existingEp] = await db
      .select()
      .from(schema.eventParticipants)
      .where(
        and(
          eq(schema.eventParticipants.eventId, defaultEventId),
          eq(schema.eventParticipants.userId, user.id),
        ),
      )
      .limit(1);

    if (existingEp) {
      if (input.contractId && existingEp.contractId !== input.contractId) {
        await db
          .update(schema.eventParticipants)
          .set({
            contractId: input.contractId,
            contractWalletId: existingWallet.id,
          })
          .where(eq(schema.eventParticipants.id, existingEp.id));
      }
      return this.assembleParticipant(existingEp);
    }

    // create event participant when not exists
    const [ep] = await db
      .insert(schema.eventParticipants)
      .values({
        eventId: defaultEventId,
        userId: user.id,
        contractWalletId: existingWallet.id,
        contractId: input.contractId ?? null,
        questProgress: input.questProgress ?? {},
        walletState: 'pending',
      })
      .returning();

    return this.assembleParticipant(ep);
  }

  async updateParticipantProgress(id: string, progress: any): Promise<any | undefined> {
    const [ep] = await db
      .update(schema.eventParticipants)
      .set({ questProgress: progress })
      .where(eq(schema.eventParticipants.id, id))
      .returning();
    if (!ep) return undefined;
    return this.assembleParticipant(ep);
  }

  async updateParticipantWallet(id: string, walletAddress: string, credentialId?: string, publicKey?: string): Promise<any | undefined> {
    // update contract wallet by ep.contractWalletId
    const [ep] = await db
      .select()
      .from(schema.eventParticipants)
      .where(eq(schema.eventParticipants.id, id));
    if (!ep) return undefined;

    let contractWalletId = ep.contractWalletId;
    if (!contractWalletId) {
      const [walletRow] = await db
        .insert(schema.contractWallets)
        .values({
          userId: ep.userId,
          address: walletAddress,
          factoryContractId:
            process.env.PASSKEY_FACTORY_CONTRACT_ID ||
            process.env.PASSKEY_SMART_WALLET_CONTRACT_ID ||
            'UNKNOWN_FACTORY',
        })
        .onConflictDoUpdate({
          target: schema.contractWallets.userId,
          set: {
            address: walletAddress,
            factoryContractId:
              process.env.PASSKEY_FACTORY_CONTRACT_ID ||
              process.env.PASSKEY_SMART_WALLET_CONTRACT_ID ||
              'UNKNOWN_FACTORY',
          },
        })
        .returning();
      contractWalletId = walletRow?.id ?? null;
    } else {
      await db
        .update(schema.contractWallets)
        .set({ address: walletAddress })
        .where(eq(schema.contractWallets.id, contractWalletId));
    }

    await db
      .update(schema.eventParticipants)
      .set({
        contractWalletId: contractWalletId ?? ep.contractWalletId,
        contractId: walletAddress,
        updatedAt: new Date(),
      })
      .where(eq(schema.eventParticipants.id, id));

    // credentialId/publicKey are not stored in current schema; ignoring persist, but return assembled
    return this.getParticipant(id);
  }

  async getUserPasskeyByCredentialId(credentialId: string): Promise<schema.UserPasskey | undefined> {
    const [up] = await db
      .select()
      .from(schema.userPasskeys)
      .where(eq(schema.userPasskeys.credentialId, credentialId));
    return up as schema.UserPasskey | undefined;
  }

  async getUserPasskeysByUserId(userId: string): Promise<schema.UserPasskey[]> {
    return await db
      .select()
      .from(schema.userPasskeys)
      .where(
        and(
          eq(schema.userPasskeys.userId, userId),
          isNull(schema.userPasskeys.revokedAt),
        ),
      );
  }

  async createUserPasskey(input: { userId: string; credentialId: string; publicKey: string; counter: number; deviceInfo?: any; label?: string }): Promise<schema.UserPasskey> {
    const [row] = await db
      .insert(schema.userPasskeys)
      .values({
        userId: input.userId,
        credentialId: input.credentialId,
        publicKey: input.publicKey,
        counter: input.counter,
        deviceInfo: input.deviceInfo ?? {},
        label: input.label,
      })
      .returning();
    return row as schema.UserPasskey;
  }

  async updateUserPasskeyUsage(input: { credentialId: string; counter?: number }): Promise<void> {
    await db
      .update(schema.userPasskeys)
      .set({
        lastUsedAt: new Date(),
        ...(typeof input.counter === 'number' ? { counter: input.counter } : {}),
      })
      .where(eq(schema.userPasskeys.credentialId, input.credentialId));
  }

  async getSystemContracts(): Promise<typeof schema.systemContracts.$inferSelect | undefined> {
    const [row] = await db
      .select()
      .from(schema.systemContracts)
      .limit(1);
    return row ?? undefined;
  }

  async upsertPasskeyContracts(input: {
    factoryId: string;
    registryId: string;
    policyId: string;
    kasContractId?: string | null;
    sbtContractId?: string | null;
  }): Promise<typeof schema.systemContracts.$inferSelect> {
    const existing = await this.getSystemContracts();
    const now = new Date();

    if (existing) {
      const updateData: Partial<typeof schema.systemContracts.$inferInsert> = {
        passkeyFactoryId: input.factoryId,
        passkeyRegistryId: input.registryId,
        passkeyPolicyId: input.policyId,
        updatedAt: now,
      };

      if (input.kasContractId) {
        updateData.kasContractId = input.kasContractId;
      }

      if (input.sbtContractId) {
        updateData.sbtContractId = input.sbtContractId;
      }

      const [updated] = await db
        .update(schema.systemContracts)
        .set(updateData)
        .where(eq(schema.systemContracts.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(schema.systemContracts)
      .values({
        passkeyFactoryId: input.factoryId,
        passkeyRegistryId: input.registryId,
        passkeyPolicyId: input.policyId,
        kasContractId: input.kasContractId ?? 'KAS_CONTRACT_PENDING',
        sbtContractId: input.sbtContractId ?? 'SBT_CONTRACT_PENDING',
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return created;
  }

  async logPasskeyEvent(input: { userId: string; eventType: 'register' | 'authenticate'; credentialId: string; result: 'success' | 'failure'; errorCode?: string | null; deviceInfo?: any; schemaVersion?: string; ipHash?: string | null; uaHash?: string | null; exitCode?: string | null; retryable?: boolean | null; healthReason?: 'view_missing' | 'auth_fail' | 'rpc_error' | null; }): Promise<schema.PasskeyEvent> {
    // Use default event context if available, otherwise null
    let eventId: string | null = null;
    try {
      eventId = await this.getDefaultEventId();
    } catch {
      eventId = null;
    }

    const [row] = await db
      .insert(schema.passkeyEvents)
      .values({
        userId: input.userId,
        eventId: eventId ?? null,
        eventType: input.eventType,
        credentialId: input.credentialId,
        result: input.result,
        schemaVersion: input.schemaVersion ?? 'v1',
        ipHash: input.ipHash ?? null,
        uaHash: input.uaHash ?? null,
        errorCode: input.errorCode ?? null,
        exitCode: input.exitCode ?? null,
        retryable: typeof input.retryable === 'boolean' ? input.retryable : null,
        deviceInfo: {
          ...(input.deviceInfo ?? {}),
          ...(input.healthReason ? { healthReason: input.healthReason } : {}),
        },
      })
      .returning();
    return row as schema.PasskeyEvent;
  }

  async updateParticipantEmail(id: string, email: string): Promise<any | undefined> {
    const [ep] = await db
      .select()
      .from(schema.eventParticipants)
      .where(eq(schema.eventParticipants.id, id));
    if (!ep) return undefined;
    await db
      .update(schema.users)
      .set({ email })
      .where(eq(schema.users.id, ep.userId));
    return this.getParticipant(id);
  }

  async createNftRecord(nft: { participantId: string; tokenId: string; contractAddress: string; metadata: any; transactionHash: string; }): Promise<any> {
    // Store as SBT record with minimal required fields
    const [ep] = await db
      .select()
      .from(schema.eventParticipants)
      .where(eq(schema.eventParticipants.id, nft.participantId));
    if (!ep) throw new Error("Participant not found");
    const [rec] = await db
      .insert(schema.sbtRecords)
      .values({
        eventParticipantId: ep.id,
        eventId: ep.eventId,
        tokenId: nft.tokenId,
        contractId: nft.contractAddress,
        metadataCid: "mock://cid",
        metadataSha256: "mock-sha256",
        txHash: nft.transactionHash,
      })
      .returning();
    return rec;
  }

  async getNftsByParticipant(participantId: string): Promise<any[]> {
    return await db
      .select()
      .from(schema.sbtRecords)
      .where(eq(schema.sbtRecords.eventParticipantId, participantId));
  }

  async createTransaction(t: { participantId: string; fromAddress: string; toAddress: string; amount: string; transactionHash: string; status: string; type?: 'faucet' | 'return' | 'sbt' | 'quest' | 'other'; assetCode?: string; memo?: string | null; metadata?: unknown; }): Promise<any> {
    const [ep] = await db
      .select()
      .from(schema.eventParticipants)
      .where(eq(schema.eventParticipants.id, t.participantId));
    if (!ep) throw new Error("Participant not found");
    const [trx] = await db
      .insert(schema.transactionRecords)
      .values({
        eventParticipantId: ep.id,
        eventId: ep.eventId,
        assetCode: t.assetCode ?? "KAS",
        type: t.type ?? "faucet",
        fromAddress: t.fromAddress,
        toAddress: t.toAddress,
        amount: t.amount,
        transactionHash: t.transactionHash,
        status: t.status as any,
        memo: t.memo ?? null,
        metadata: t.metadata ?? null,
      })
      .returning();

    try {
      if ((t.assetCode ?? 'KAS') === 'KAS') {
        const participant = await this.getParticipant(t.participantId);
        const walletAddress = participant?.walletAddress;
        if (walletAddress) {
          const currentBalance = new BigNumber(ep.kasBalanceSnapshot ?? '0');
          const amount = new BigNumber(t.amount ?? '0');
          let delta = new BigNumber(0);
          const kasTreasury = process.env.KAS_TREASURY_ADDRESS;
          if (kasTreasury && t.fromAddress === kasTreasury && t.toAddress === walletAddress) {
            delta = delta.plus(amount);
          }
          if (t.fromAddress === walletAddress) {
            delta = delta.minus(amount);
          }
          if (!delta.isZero()) {
            const next = currentBalance.plus(delta);
            await db
              .update(schema.eventParticipants)
              .set({ kasBalanceSnapshot: next.decimalPlaces(7, BigNumber.ROUND_FLOOR).toString() })
              .where(eq(schema.eventParticipants.id, ep.id));
          }
        }
      }
    } catch (error) {
      console.warn('[storage] failed to update kasBalanceSnapshot', error);
    }

    return trx;
  }

  async createReturnTransaction(input: { participantId: string; fromAddress: string; toAddress: string; amount: string; transactionHash: string; status: 'pending' | 'confirmed' | 'failed'; memo?: string | null; metadata?: unknown; }): Promise<any> {
    return this.createTransaction({
      participantId: input.participantId,
      fromAddress: input.fromAddress,
      toAddress: input.toAddress,
      amount: input.amount,
      transactionHash: input.transactionHash,
      status: input.status,
      type: 'return',
      memo: input.memo ?? null,
      metadata: input.metadata ?? null,
    });
  }

  async getTransactionsByParticipant(participantId: string): Promise<any[]> {
    return await db
      .select()
      .from(schema.transactionRecords)
      .where(eq(schema.transactionRecords.eventParticipantId, participantId));
  }

  async listReturnTransactionsByParticipant(participantId: string, limit = 10): Promise<any[]> {
    return await db
      .select()
      .from(schema.transactionRecords)
      .where(
        and(
          eq(schema.transactionRecords.eventParticipantId, participantId),
          eq(schema.transactionRecords.type, 'return'),
        ),
      )
      .orderBy(desc(schema.transactionRecords.createdAt))
      .limit(limit);
  }

  async listReturnTransactions(limit = 10): Promise<any[]> {
    return await db
      .select()
      .from(schema.transactionRecords)
      .where(eq(schema.transactionRecords.type, 'return'))
      .orderBy(desc(schema.transactionRecords.createdAt))
      .limit(limit);
  }

  async getLatestReturnTransaction(participantId: string): Promise<any | undefined> {
    const rows = await this.listReturnTransactionsByParticipant(participantId, 1);
    return rows[0] ?? undefined;
  }

  async updateTransactionStatus(id: string, status: string, hash?: string): Promise<any | undefined> {
    const updateData: any = { status };
    if (hash) updateData.transactionHash = hash;
    const [trx] = await db
      .update(schema.transactionRecords)
      .set(updateData)
      .where(eq(schema.transactionRecords.id, id))
      .returning();
    return trx || undefined;
  }

  async createKasFaucetLog(input: {
    eventParticipantId: string;
    amount: string;
    txHash: string;
    status?: 'pending' | 'confirmed' | 'failed';
    cooldownUntil?: Date | null;
    staffId?: string | null;
    staffIpHash?: string | null;
    staffUaHash?: string | null;
  }): Promise<typeof schema.kasFaucetLogs.$inferSelect> {
    const [row] = await db
      .insert(schema.kasFaucetLogs)
      .values({
        eventParticipantId: input.eventParticipantId,
        amount: input.amount,
        txHash: input.txHash,
        status: (input.status ?? 'pending') as any,
        cooldownUntil: input.cooldownUntil ?? null,
        staffId: input.staffId ?? null,
        staffIpHash: input.staffIpHash ?? null,
        staffUaHash: input.staffUaHash ?? null,
      })
      .returning();
    return row;
  }

  async listKasFaucetLogs(limit = 10): Promise<
    Array<{
      id: string;
      eventParticipantId: string;
      amount: string;
      txHash: string;
      status: 'pending' | 'confirmed' | 'failed';
      createdAt: Date;
    }>
  > {
    const rows = await db
      .select()
      .from(schema.kasFaucetLogs)
      .orderBy(desc(schema.kasFaucetLogs.createdAt))
      .limit(limit);
    return rows as any;
  }

  async updateUserLastLogin(userId: string, lastLoginAt: Date = new Date()): Promise<void> {
    await db
      .update(schema.users)
      .set({ lastLoginAt })
      .where(eq(schema.users.id, userId));
  }

  async findSbtRecordByTokenId(tokenId: string): Promise<typeof schema.sbtRecords.$inferSelect | undefined> {
    const [record] = await db
      .select()
      .from(schema.sbtRecords)
      .where(eq(schema.sbtRecords.tokenId, tokenId))
      .limit(1);
    return record ?? undefined;
  }

  async findActiveSbtRecordByParticipant(participantId: string): Promise<typeof schema.sbtRecords.$inferSelect | undefined> {
    const [record] = await db
      .select()
      .from(schema.sbtRecords)
      .where(
        and(
          eq(schema.sbtRecords.eventParticipantId, participantId),
          isNull(schema.sbtRecords.revokedAt),
        ),
      )
      .orderBy(desc(schema.sbtRecords.mintedAt))
      .limit(1);
    return record ?? undefined;
  }

  async listActiveSbtRecordsByEvent(eventId: string, limit: number): Promise<typeof schema.sbtRecords.$inferSelect[]> {
    return await db
      .select()
      .from(schema.sbtRecords)
      .where(
        and(
          eq(schema.sbtRecords.eventId, eventId),
          isNull(schema.sbtRecords.revokedAt),
        ),
      )
      .orderBy(asc(schema.sbtRecords.mintedAt))
      .limit(limit);
  }

  async findLatestSbtRecordByParticipant(participantId: string, eventId: string): Promise<typeof schema.sbtRecords.$inferSelect | undefined> {
    const [record] = await db
      .select()
      .from(schema.sbtRecords)
      .where(
        and(
          eq(schema.sbtRecords.eventParticipantId, participantId),
          eq(schema.sbtRecords.eventId, eventId),
        ),
      )
      .orderBy(desc(schema.sbtRecords.mintedAt))
      .limit(1);
    return record ?? undefined;
  }

  async createSbtRecord(input: {
    eventParticipantId: string;
    eventId: string;
    tokenId: string;
    contractId: string;
    metadataCid: string;
    metadataSha256: string;
    txHash?: string | null;
    mintedAt?: Date;
  }): Promise<typeof schema.sbtRecords.$inferSelect> {
    const [record] = await db
      .insert(schema.sbtRecords)
      .values({
        eventParticipantId: input.eventParticipantId,
        eventId: input.eventId,
        tokenId: input.tokenId,
        contractId: input.contractId,
        metadataCid: input.metadataCid,
        metadataSha256: input.metadataSha256,
        txHash: input.txHash ?? null,
        mintedAt: input.mintedAt ?? new Date(),
      })
      .returning();

    await this.updateParticipantSbtStatus(input.eventParticipantId, 'minted');
    return record;
  }

  async markSbtRecordRevoked(input: {
    recordId: string;
    revokeReason: string;
    revokedAt: Date;
    txHash?: string | null;
  }): Promise<typeof schema.sbtRecords.$inferSelect | undefined> {
    const [record] = await db
      .update(schema.sbtRecords)
      .set({
        revokeReason: input.revokeReason,
        revokedAt: input.revokedAt,
        txHash: input.txHash ?? null,
      })
      .where(eq(schema.sbtRecords.id, input.recordId))
      .returning();

    if (record) {
      await this.updateParticipantSbtStatus(record.eventParticipantId, 'revoked');
    }

    return record ?? undefined;
  }

  async updateParticipantSbtStatus(eventParticipantId: string, status: 'none' | 'minted' | 'revoked'): Promise<void> {
    await db
      .update(schema.eventParticipants)
      .set({ sbtStatus: status, updatedAt: new Date() })
      .where(eq(schema.eventParticipants.id, eventParticipantId));
  }

  async upsertIpfsAsset(input: {
    cid: string;
    sha256: string;
    kind?: 'nft-metadata' | 'nft-image' | 'document';
    pinProvider?: string | null;
    pinRequestId?: string | null;
    pinnedAt?: Date | null;
  }): Promise<void> {
    await db
      .insert(schema.ipfsAssets)
      .values({
        cid: input.cid,
        kind: input.kind ?? 'nft-metadata',
        sha256: input.sha256,
        pinProvider: input.pinProvider ?? null,
        pinRequestId: input.pinRequestId ?? null,
        pinnedAt: input.pinnedAt ?? null,
      })
      .onConflictDoUpdate({
        target: schema.ipfsAssets.cid,
        set: {
          sha256: input.sha256,
          pinProvider: input.pinProvider ?? null,
          pinRequestId: input.pinRequestId ?? null,
          pinnedAt: input.pinnedAt ?? null,
        },
      });
  }
}

export const storage = new DatabaseStorage();
