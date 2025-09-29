import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createSbtRouter } from '../controllers/sbtController';
import { SbtContractError, SBT_RETRY_DELAYS_MS } from '../services/sbtContract';

const TEST_EVENT_ID = '11111111-1111-4111-8111-111111111111';
const TEST_WALLET = 'GAVPR4TZK6TRTHJT3GOZVWPBGJ4IDKK3TUEKDBDXSU26XN5IRW4SCCCS';
const TEST_CONTRACT_ID = 'CDKM5WQAVFL7OL4MRNSNFVQVHPR7HGUUCQXNWHI6AINZW2PASO7O4VFF';
const TEST_TOKEN_ID = 'f'.repeat(64);

function createApp(deps: any) {
  const app = express();
  app.use(express.json());
  app.use('/api/sbt', createSbtRouter(deps));
  return app;
}

describe('SBT controller', () => {
  const originalContractId = process.env.POAP_SBT_CONTRACT_ID;
  const originalRetryDelays = [...SBT_RETRY_DELAYS_MS];

  beforeEach(() => {
    process.env.POAP_SBT_CONTRACT_ID = TEST_CONTRACT_ID;
    process.env.KAS_NETWORK = 'testnet';
    process.env.KAS_RPC_URL = 'https://soroban-testnet.stellar.org';
    SBT_RETRY_DELAYS_MS.length = 0;
    SBT_RETRY_DELAYS_MS.push(0, 0);
  });

  afterEach(() => {
    if (originalContractId) {
      process.env.POAP_SBT_CONTRACT_ID = originalContractId;
    } else {
      delete process.env.POAP_SBT_CONTRACT_ID;
    }
    SBT_RETRY_DELAYS_MS.length = 0;
    SBT_RETRY_DELAYS_MS.push(...originalRetryDelays);
    vi.restoreAllMocks();
  });

  it('POST /api/sbt/mint maps contract AlreadyClaimed to 409', async () => {
    const fakeStorage = {
      getParticipant: vi.fn().mockResolvedValue({
        id: 'ep1',
        eventId: TEST_EVENT_ID,
        walletAddress: TEST_WALLET,
      }),
      findSbtRecordByTokenId: vi.fn().mockResolvedValue(null),
      upsertIpfsAsset: vi.fn(),
      createSbtRecord: vi.fn().mockResolvedValue({
        id: 'rec1',
        mintedAt: new Date(),
        metadataCid: 'bafy123',
        txHash: null,
      }),
      getSystemContracts: vi.fn().mockResolvedValue({ sbtContractId: TEST_CONTRACT_ID }),
    };

    const fakeContract = {
      mint: vi.fn().mockRejectedValue(new SbtContractError('already_claimed', 'token already claimed')),
    };

    const app = createApp({ storage: fakeStorage, contract: fakeContract, adminToken: null });

    const res = await request(app)
      .post('/api/sbt/mint')
      .send({
        participantId: 'ep1',
        walletAddress: TEST_WALLET,
        eventId: TEST_EVENT_ID,
        metadataCid: 'bafybeigdyrzt5bprxhknsqn27gnwyerkd47lefel55pmtltkrq3w5uqw4e',
        metadataSha256: 'a'.repeat(64),
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('token_already_minted');
    expect(fakeStorage.createSbtRecord).not.toHaveBeenCalled();
  });

  it('POST /api/sbt/revoke scope=event applies retries and skip reasons', async () => {
    let revokeCalls = 0;

    const fakeRecords = [
      { id: 'r1', tokenId: TEST_TOKEN_ID, eventParticipantId: 'ep1', eventId: TEST_EVENT_ID },
      { id: 'r2', tokenId: 'e'.repeat(64), eventParticipantId: 'ep2', eventId: TEST_EVENT_ID },
    ];

    const fakeStorage = {
      listActiveSbtRecordsByEvent: vi.fn().mockResolvedValue(fakeRecords),
      getParticipant: vi.fn()
        .mockResolvedValueOnce({ id: 'ep1', walletAddress: TEST_WALLET })
        .mockResolvedValueOnce({ id: 'ep2', walletAddress: null }),
      markSbtRecordRevoked: vi.fn().mockImplementation(async () => ({ revokedAt: new Date() })),
      getSystemContracts: vi.fn().mockResolvedValue({ sbtContractId: TEST_CONTRACT_ID }),
    };

    const fakeContract = {
      revoke: vi.fn().mockImplementation(async () => {
        revokeCalls += 1;
        if (revokeCalls === 1) {
          throw new SbtContractError('soroban_unavailable', 'network busy');
        }
        return { tokenId: TEST_TOKEN_ID, revokedAt: Math.floor(Date.now() / 1000), txHash: '1'.repeat(64) };
      }),
    };

    const app = createApp({ storage: fakeStorage, contract: fakeContract, adminToken: null });

    const res = await request(app)
      .post('/api/sbt/revoke')
      .send({ scope: 'event', eventId: TEST_EVENT_ID, reason: 'cleanup', batchSize: 2 });

    expect(res.status).toBe(200);
    expect(res.body.processed).toBe(2);
    expect(res.body.hasMore).toBe(false);
    expect(res.body.revoked).toEqual([
      expect.objectContaining({ tokenId: TEST_TOKEN_ID }),
    ]);
    expect(res.body.skipped).toEqual([
      { tokenId: fakeRecords[1].tokenId, reason: 'participant_wallet_missing' },
    ]);
    expect(revokeCalls).toBe(2);
  });
});
