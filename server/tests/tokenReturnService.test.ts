import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import express from "express";
import request from "supertest";
import { TokenReturnService, createTokenReturnService } from "../services/tokenReturnService";
import { resetTokenReturnConfigCache } from "../config/tokenReturn";
import type { IStorage } from "../storage";
import { createTokenReturnRouter } from "../controllers/tokenReturnController";
import { signParticipantToken } from "../auth/participantToken";
import { resetParticipantAuthConfigCache } from "../config/auth";
import { requireParticipantAuth } from "../middleware/requireParticipantAuth";

type ReturnRecord = {
  id: string;
  amount: string;
  status: "pending" | "confirmed" | "failed";
  transactionHash: string | null;
  createdAt: string | Date;
  metadata?: unknown;
};

type Participant = {
  id: string;
  userId: string;
  walletAddress: string;
  contractId: string;
  walletState?: string;
  questProgress: Record<string, unknown>;
  rpId?: string;
  origin?: string;
  kasBalanceSnapshot?: string;
  passkeyCredentialId?: string | null;
  passkeyPublicKey?: string | null;
};

function createStorageMock(overrides: Partial<IStorage> = {}) {
  const defaultParticipant: Participant = {
    id: "p1",
    userId: "u1",
    walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCD",
    contractId: "CCXCFFCGLORY7WYEUUKFDUN7DTA23CR4VPJVYAFM7NAV23324U43SBGL",
    walletState: "ready",
    questProgress: {},
    rpId: "localhost",
    origin: "http://localhost:3000",
    kasBalanceSnapshot: "5.5000000",
  };

  const latestReturn: ReturnRecord = {
    id: "r1",
    amount: "2.0000000",
    status: "confirmed",
    transactionHash: "txhash",
    createdAt: new Date("2024-01-01T00:00:00.000Z"),
  };

  const historyRows: ReturnRecord[] = [
    {
      id: "h1",
      amount: "1.5000000",
      status: "confirmed",
      transactionHash: "historyhash",
      createdAt: new Date("2024-01-02T00:00:00.000Z"),
    },
  ];

  const allTransactions = [
    {
      id: "t1",
      type: "faucet",
      amount: "30.0000000",
      assetCode: "KAS",
      status: "confirmed",
      fromAddress: "treasury",
      toAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCD",
    },
    {
      id: "t2",
      type: "return",
      amount: "24.5000000",
      assetCode: "KAS",
      status: "confirmed",
      fromAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCD",
      toAddress: "admin",
    },
    {
      id: "t3",
      type: "faucet",
      amount: "30.0000000",
      assetCode: "MAS",
      status: "confirmed",
      fromAddress: "treasury",
      toAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCD",
    },
  ];

  const calls = {
    createReturnTransaction: [] as any[],
    updateParticipantProgress: [] as any[],
  };

  const base: Partial<IStorage> = {
    async getParticipant() {
      return { ...defaultParticipant };
    },
    async getLatestReturnTransaction() {
      return { ...latestReturn };
    },
    async listReturnTransactionsByParticipant() {
      return historyRows.map((row) => ({ ...row }));
    },
    async getTransactionsByParticipant() {
      return allTransactions.map((row) => ({ ...row }));
    },
    async createReturnTransaction(input) {
      calls.createReturnTransaction.push(input);
      return {
        id: "created-id",
        ...input,
        transactionHash: input.transactionHash,
        status: input.status,
        metadata: input.metadata ?? null,
      };
    },
    async updateParticipantProgress(id: string, progress: any) {
      calls.updateParticipantProgress.push({ id, progress });
      return { ...defaultParticipant, questProgress: progress };
    },
  };

  return {
    storage: { ...base, ...overrides } as IStorage,
    calls,
    defaultParticipant,
    latestReturn,
    historyRows,
  };
}

function makeAuthHeader(participantId: string, userId = 'u1') {
  const token = signParticipantToken({ participantId, userId });
  return `Bearer ${token}`;
}

const PARTICIPANT_TEST_SECRET = 'test-secret-for-token-return-auth';

beforeEach(() => {
  process.env.PARTICIPANT_JWT_SECRET = PARTICIPANT_TEST_SECRET;
  process.env.PARTICIPANT_JWT_TTL_SECONDS = '3600';
  resetParticipantAuthConfigCache();
});

afterEach(() => {
  delete process.env.PARTICIPANT_JWT_SECRET;
  delete process.env.PARTICIPANT_JWT_TTL_SECONDS;
  delete process.env.KAS_CALLER_ADDRESS;
  resetParticipantAuthConfigCache();
});

describe("TokenReturnService", () => {
  beforeEach(() => {
    process.env.KAS_ADMIN_RETURN_ADDRESS = "GD6D4JS3H3MKO3SXZXLWJKFWKWXD3WE7JUZ7WXY6INF75RRZKHMCEIA5";
    process.env.TOKEN_RETURN_MIN_AMOUNT = "1.0000000";
    process.env.KAS_TREASURY_ADDRESS = "treasury";
    process.env.KAS_CONTRACT_ID = "CC6XDVZGLTJTCWVIFM5OJHDKJLE3XAELSBXFDWMMD77UAAF6KOFSPCYT";
    process.env.KAS_CALLER_ADDRESS = "GDS4ZR6NEExampleKASCallerADDRESSPLACEHOLDER1234567";
    resetTokenReturnConfigCache();
  });

  it("getBalance returns wallet details and last return info", async () => {
    const { storage, latestReturn } = createStorageMock();
    const service = new TokenReturnService({ storage });

    const result = await service.getBalance("p1");

    expect(result.walletAddress).toBe("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCD");
    expect(result.minimumAmountKas).toBe("1.0000000");
    expect(result.adminAddress).toBe("GD6D4JS3H3MKO3SXZXLWJKFWKWXD3WE7JUZ7WXY6INF75RRZKHMCEIA5");
    expect(result.tokenContractId).toBe(process.env.KAS_CONTRACT_ID);
    expect(result.sponsorAddress).toBe(process.env.KAS_CALLER_ADDRESS);
    expect(result.balanceKas).toBe("5.5000000");
    expect(result.lastReturn?.id).toBe(latestReturn.id);
    expect(result.lastReturn?.status).toBe("confirmed");
  });

  it("transfer succeeds and records transaction", async () => {
    const { storage, calls } = createStorageMock();
    const kasContractStub = {
      async transferFromWallet() {
        return {
          amount: "1.5000000",
          txHash: "0xhash",
          timestamp: 1710000000,
        };
      },
    } as any;

    const service = createTokenReturnService({ storage, kasContract: kasContractStub });

    const result = await service.transfer({
      participantId: "p1",
      amountKas: "1.5000000",
      memo: "thanks",
      signedInvocation: {
        tx: 'tx',
        simulationResult: { auth: ['auth-entry'] },
        simulationTransactionData: 'data',
      },
    });

    expect(result.transaction.transactionHash).toBe("0xhash");
    expect(result.transaction.amount).toBe("1.5000000");
    expect(calls.createReturnTransaction).toHaveLength(1);
    expect(calls.createReturnTransaction[0].memo).toBe("thanks");
    expect(calls.updateParticipantProgress).toHaveLength(1);
    expect(calls.updateParticipantProgress[0].id).toBe("p1");
  });

  it("transfer throws when amount below minimum", async () => {
    const { storage } = createStorageMock();
    const service = createTokenReturnService({ storage, kasContract: { transferFromWallet: async () => ({}) } as any });

    await expect(service.transfer({ participantId: "p1", amountKas: "0.5000000" })).rejects.toThrowError("amount_below_minimum");
  });

  it("transfer requires signedInvocation in rpc mode", async () => {
    process.env.KAS_RPC_MODE = 'rpc';
    const { storage } = createStorageMock();
    const service = createTokenReturnService({ storage, kasContract: { transferFromWallet: async () => ({}) } as any });

    await expect(service.transfer({ participantId: "p1", amountKas: "2.0000000" })).rejects.toThrowError("signed_invocation_required");

    delete process.env.KAS_RPC_MODE;
    resetTokenReturnConfigCache();
  });

  it("transfer requires signedXdr when Launchtube is configured", async () => {
    process.env.LAUNCHTUBE_URL = "https://relay.test";
    process.env.LAUNCHTUBE_JWT = "token";
    process.env.KAS_RPC_MODE = 'launchtube';
    const { storage } = createStorageMock();
    const service = createTokenReturnService({ storage, kasContract: { transferFromWallet: async () => ({}) } as any });

    await expect(service.transfer({ participantId: "p1", amountKas: "2.0000000" })).rejects.toThrowError("signed_xdr_required");

    delete process.env.LAUNCHTUBE_URL;
    delete process.env.LAUNCHTUBE_JWT;
    delete process.env.KAS_RPC_MODE;
    resetTokenReturnConfigCache();
  });

  it("transfer throws when wallet state is not ready", async () => {
    const mock = createStorageMock();
    const storage: IStorage = {
      ...mock.storage,
      async getParticipant() {
        return { ...mock.defaultParticipant, walletState: "pending" };
      },
    };
    const service = createTokenReturnService({ storage, kasContract: { transferFromWallet: async () => ({}) } as any });

    await expect(service.transfer({ participantId: "p1", amountKas: "2.0000000" })).rejects.toThrowError("wallet_not_ready");
  });

  it("listHistory returns mapped rows", async () => {
    const { storage, historyRows } = createStorageMock();
    const service = createTokenReturnService({ storage });

    const history = await service.listHistory("p1", 5);

    expect(history).toHaveLength(historyRows.length);
    expect(history[0].status).toBe("confirmed");
    expect(history[0].txHash).toBe("historyhash");
  });
});

describe("TokenReturnController", () => {
  const storageStub = createStorageMock().storage;

  it("GET /balance returns service payload", async () => {
    const app = express();
    app.use(express.json());

    const service = {
      async getBalance() {
        return {
          walletAddress: "GTEST",
          minimumAmountKas: "1.0000000",
          adminAddress: "GADMIN",
          tokenContractId: "CTOKEN",
          balanceKas: "2.0000000",
          lastReturn: null,
        };
      },
    } as any;

    app.use("/api/token-return", requireParticipantAuth, createTokenReturnRouter({ storage: storageStub, service }));

    const participantId = "11111111-1111-4111-8111-111111111111";
    const res = await request(app)
      .get(`/api/token-return/balance?participantId=${participantId}`)
      .set('Authorization', makeAuthHeader(participantId));
    expect(res.status).toBe(200);
    expect(res.body.walletAddress).toBe("GTEST");
  });

  it("POST /transfer maps domain errors to HTTP responses", async () => {
    const app = express();
    app.use(express.json());

    const service = {
      async transfer() {
        throw new Error("amount_below_minimum");
      },
    } as any;

    app.use("/api/token-return", requireParticipantAuth, createTokenReturnRouter({ storage: storageStub, service }));

    const participantId = "11111111-1111-4111-8111-111111111111";
    const res = await request(app)
      .post("/api/token-return/transfer")
      .set('Authorization', makeAuthHeader(participantId))
      .send({
        participantId,
        amountKas: "0.1",
        signedInvocation: { tx: 'tx', simulationResult: { auth: ['entry'] }, simulationTransactionData: 'data' },
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("amount_below_minimum");
  });

  it("GET /history returns logs array", async () => {
    const app = express();
    app.use(express.json());

    const service = {
      async listHistory() {
        return [
          { id: "1", amountKas: "1.0", status: "confirmed", txHash: "hash", createdAt: new Date().toISOString() },
        ];
      },
    } as any;

    app.use("/api/token-return", requireParticipantAuth, createTokenReturnRouter({ storage: storageStub, service }));

    const participantId = "11111111-1111-4111-8111-111111111111";
    const res = await request(app)
      .get(`/api/token-return/history?participantId=${participantId}`)
      .set('Authorization', makeAuthHeader(participantId));
    expect(res.status).toBe(200);
    expect(res.body.logs).toHaveLength(1);
    expect(res.body.logs[0].status).toBe("confirmed");
  });
});
