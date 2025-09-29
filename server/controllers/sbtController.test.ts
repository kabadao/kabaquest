import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import express from 'express';
import { randomUUID } from 'crypto';
import { createSbtRouter } from './sbtController';
import type { IStorage } from '../storage';
import { computeTokenId } from '../utils/sbt';
import type { SbtContractClient, MintContractParams, MintContractResult, RevokeContractParams, RevokeContractResult } from '../services/sbtContract';

const ADMIN_TOKEN = 'secret-token';

type Participant = {
  id: string;
  eventId: string;
  walletAddress: string;
  questProgress?: any;
};

type InMemoryRecord = {
  id: string;
  eventParticipantId: string;
  eventId: string;
  tokenId: string;
  contractId: string;
  metadataCid: string;
  metadataSha256: string;
  txHash: string | null;
  mintedAt: Date;
  revokedAt: Date | null;
  revokeReason: string | null;
};

type InMemoryIpfsAsset = {
  cid: string;
  sha256: string;
  kind: string;
};

class InMemoryContract implements SbtContractClient {
  public minted: MintContractParams[] = [];
  public revoked: RevokeContractParams[] = [];

  async mint(input: MintContractParams): Promise<MintContractResult> {
    this.minted.push(input);
    return {
      tokenId: input.expectedTokenId ?? 'unknown',
      issuedAt: Math.floor(Date.now() / 1000),
      txHash: 'minttx',
    };
  }

  async revoke(input: RevokeContractParams): Promise<RevokeContractResult> {
    this.revoked.push(input);
    return {
      tokenId: input.tokenId,
      revokedAt: Math.floor(Date.now() / 1000),
      txHash: 'revoketx',
    };
  }
}

function createInMemoryStorage(): {
  storage: IStorage;
  participants: Map<string, Participant>;
  records: InMemoryRecord[];
  statuses: Map<string, 'none' | 'minted' | 'revoked'>;
  ipfsAssets: InMemoryIpfsAsset[];
} {
  const participants = new Map<string, Participant>();
  const records: InMemoryRecord[] = [];
  const statuses = new Map<string, 'none' | 'minted' | 'revoked'>();
  const ipfsAssets: InMemoryIpfsAsset[] = [];

  const storage: Partial<IStorage> = {
    async getParticipant(id: string) {
      const participant = participants.get(id);
      return participant ? { ...participant } : undefined;
    },
    async getParticipantByEmail() {
      return undefined;
    },
    async getParticipantByWalletAddress(address: string, eventId?: string) {
      for (const participant of participants.values()) {
        if (participant.walletAddress === address && (!eventId || participant.eventId === eventId)) {
          return { ...participant };
        }
      }
      return undefined;
    },
    async createParticipant() {
      throw new Error('not implemented in test');
    },
    async updateParticipantProgress() {
      throw new Error('not implemented in test');
    },
    async updateParticipantWallet() {
      throw new Error('not implemented in test');
    },
    async getUserPasskeyByCredentialId() {
      return undefined;
    },
    async getUserPasskeysByUserId() {
      return [];
    },
    async createUserPasskey() {
      throw new Error('not implemented in test');
    },
    async updateUserPasskeyUsage() {
      throw new Error('not implemented in test');
    },
    async getSystemContracts() {
      return {
        id: randomUUID(),
        passkeyFactoryId: 'factory',
        passkeyRegistryId: 'registry',
        passkeyPolicyId: 'policy',
        kasContractId: 'kas',
        sbtContractId: 'C000SBTCONTRACT',
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any;
    },
    async upsertPasskeyContracts() {
      throw new Error('not implemented in test');
    },
    async logPasskeyEvent() {
      throw new Error('not implemented in test');
    },
    async updateUserLastLogin() {
      return;
    },
    async updateParticipantEmail() {
      throw new Error('not implemented in test');
    },
    async createNftRecord() {
      throw new Error('legacy nft path not used in test');
    },
    async getNftsByParticipant() {
      return [];
    },
    async createTransaction() {
      throw new Error('not implemented in test');
    },
    async getTransactionsByParticipant() {
      return [];
    },
    async listReturnTransactionsByParticipant() {
      return [];
    },
    async listReturnTransactions() {
      return [];
    },
    async updateTransactionStatus() {
      throw new Error('not implemented in test');
    },
    async findSbtRecordByTokenId(tokenId: string) {
      return records.find((record) => record.tokenId === tokenId);
    },
    async findActiveSbtRecordByParticipant(participantId: string) {
      return records.find(
        (record) =>
          record.eventParticipantId === participantId &&
          record.revokedAt === null,
      );
    },
    async findLatestSbtRecordByParticipant(participantId: string, eventId: string) {
      return records
        .filter((record) => record.eventParticipantId === participantId && record.eventId === eventId)
        .slice()
        .sort((a, b) => b.mintedAt.getTime() - a.mintedAt.getTime())[0];
    },
    async listActiveSbtRecordsByEvent(eventId: string, limit: number) {
      return records
        .filter((record) => record.eventId === eventId && record.revokedAt === null)
        .slice(0, limit);
    },
    async createSbtRecord(input) {
      const record: InMemoryRecord = {
        id: randomUUID(),
        eventParticipantId: input.eventParticipantId,
        eventId: input.eventId,
        tokenId: input.tokenId,
        contractId: input.contractId,
        metadataCid: input.metadataCid,
        metadataSha256: input.metadataSha256,
        txHash: input.txHash ?? null,
        mintedAt: input.mintedAt ?? new Date(),
        revokedAt: null,
        revokeReason: null,
      };
      records.push(record);
      statuses.set(input.eventParticipantId, 'minted');
      return record;
    },
    async markSbtRecordRevoked(input) {
      const record = records.find((item) => item.id === input.recordId);
      if (!record) return undefined;
      record.revokedAt = input.revokedAt;
      record.revokeReason = input.revokeReason;
      record.txHash = input.txHash ?? record.txHash;
      statuses.set(record.eventParticipantId, 'revoked');
      return record;
    },
    async updateParticipantSbtStatus(eventParticipantId: string, status: 'none' | 'minted' | 'revoked') {
      statuses.set(eventParticipantId, status);
    },
    async upsertIpfsAsset(asset) {
      const existingIndex = ipfsAssets.findIndex((item) => item.cid === asset.cid);
      const entry: InMemoryIpfsAsset = {
        cid: asset.cid,
        sha256: asset.sha256,
        kind: asset.kind ?? 'nft-metadata',
      };
      if (existingIndex >= 0) {
        ipfsAssets[existingIndex] = entry;
      } else {
        ipfsAssets.push(entry);
      }
    },
  };

  return {
    storage: storage as IStorage,
    participants,
    records,
    statuses,
    ipfsAssets,
  };
}

async function startApp(app: express.Express): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = await new Promise<import('http').Server>((resolve) => {
    const srv = app.listen(0, () => resolve(srv));
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  const close = () =>
    new Promise<void>((resolve, reject) => {
      server.close((err?: Error) => (err ? reject(err) : resolve()));
    });
  return { baseUrl, close };
}

let storageFactory: ReturnType<typeof createInMemoryStorage>;
let contract: InMemoryContract;

beforeEach(() => {
  storageFactory = createInMemoryStorage();
  contract = new InMemoryContract();
});

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(
    createSbtRouter({
      storage: storageFactory.storage,
      contract,
      adminToken: ADMIN_TOKEN,
    }),
  );
  return app;
}

test('POST /sbt/mint mints a new SBT and stores record', async () => {
  const participant: Participant = {
    id: randomUUID(),
    eventId: randomUUID(),
    walletAddress: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFCT4',
  };
  storageFactory.participants.set(participant.id, participant);

  const app = buildApp();
  const { baseUrl, close } = await startApp(app);
  try {
    const response = await fetch(`${baseUrl}/mint`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-token': ADMIN_TOKEN,
      },
      body: JSON.stringify({
        participantId: participant.id,
        eventId: participant.eventId,
        metadataCid: 'bafybeigdyrzt5yhz',
        metadataSha256: 'a'.repeat(64),
      }),
    });

    assert.equal(response.status, 201);
    const json = await response.json();
    const expectedTokenId = computeTokenId(participant.eventId, participant.walletAddress);
    assert.equal(json.tokenId, expectedTokenId);
    assert.equal(storageFactory.records.length, 1);
    assert.equal(storageFactory.records[0].tokenId, expectedTokenId);
    assert.equal(storageFactory.statuses.get(participant.id), 'minted');
  } finally {
    await close();
  }
});

test('POST /sbt/mint prevents duplicate mint', async () => {
  const participant: Participant = {
    id: randomUUID(),
    eventId: randomUUID(),
    walletAddress: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAITA4',
  };
  storageFactory.participants.set(participant.id, participant);

  const tokenId = computeTokenId(participant.eventId, participant.walletAddress);
  storageFactory.records.push({
    id: randomUUID(),
    eventParticipantId: participant.id,
    eventId: participant.eventId,
    tokenId,
    contractId: 'C000SBTCONTRACT',
    metadataCid: 'bafybeigdyrzt5yhz',
    metadataSha256: 'a'.repeat(64),
    txHash: 'minttx',
    mintedAt: new Date(),
    revokedAt: null,
    revokeReason: null,
  });

  const app = buildApp();
  const { baseUrl, close } = await startApp(app);
  try {
    const response = await fetch(`${baseUrl}/mint`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-token': ADMIN_TOKEN,
      },
      body: JSON.stringify({
        participantId: participant.id,
        eventId: participant.eventId,
        metadataCid: 'bafybabcdrandom',
        metadataSha256: 'b'.repeat(64),
      }),
    });

    assert.equal(response.status, 409);
  } finally {
    await close();
  }
});

test('POST /sbt/revoke (individual) updates record and status', async () => {
  const participant: Participant = {
    id: randomUUID(),
    eventId: randomUUID(),
    walletAddress: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAK3IM',
  };
  storageFactory.participants.set(participant.id, participant);

  const tokenId = computeTokenId(participant.eventId, participant.walletAddress);
  const record: InMemoryRecord = {
    id: randomUUID(),
    eventParticipantId: participant.id,
    eventId: participant.eventId,
    tokenId,
    contractId: 'C000SBTCONTRACT',
    metadataCid: 'bafybeigdyrzt5yhz',
    metadataSha256: 'a'.repeat(64),
    txHash: 'minttx',
    mintedAt: new Date(),
    revokedAt: null,
    revokeReason: null,
  };
  storageFactory.records.push(record);

  const app = buildApp();
  const { baseUrl, close } = await startApp(app);
  try {
    const response = await fetch(`${baseUrl}/revoke`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-token': ADMIN_TOKEN,
      },
      body: JSON.stringify({ tokenId, reason: 'duplicate entry' }),
    });

    assert.equal(response.status, 200);
    const json = await response.json();
    assert.equal(json.success, true);
    assert.ok(json.revokedAt);
    assert.equal(storageFactory.statuses.get(participant.id), 'revoked');
    assert.notEqual(storageFactory.records[0].revokedAt, null);
  } finally {
    await close();
  }
});

test('GET /sbt/has-claimed reflects minted status', async () => {
  const participant: Participant = {
    id: randomUUID(),
    eventId: randomUUID(),
    walletAddress: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFCT4',
  };
  storageFactory.participants.set(participant.id, participant);

  const tokenId = computeTokenId(participant.eventId, participant.walletAddress);
  storageFactory.records.push({
    id: randomUUID(),
    eventParticipantId: participant.id,
    eventId: participant.eventId,
    tokenId,
    contractId: 'C000SBTCONTRACT',
    metadataCid: 'bafybeigdyrzt5yhz',
    metadataSha256: 'a'.repeat(64),
    txHash: 'minttx',
    mintedAt: new Date(),
    revokedAt: null,
    revokeReason: null,
  });

  const app = buildApp();
  const { baseUrl, close } = await startApp(app);
  try {
    const response = await fetch(
      `${baseUrl}/has-claimed?eventId=${participant.eventId}&participantId=${participant.id}`,
    );

    assert.equal(response.status, 200);
    const json = await response.json();
    assert.equal(json.claimed, true);
    assert.equal(json.tokenId, tokenId);
  } finally {
    await close();
  }
});
