import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import express from 'express';
import { registerRoutes } from '../routes';
import { storage as storageSingleton } from '../storage';
import { walletOrchestrator as orchestratorSingleton } from '../wallet/WalletOrchestrator';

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

beforeEach(() => {
  // reset env for deterministic salts
  process.env.KAS_NETWORK = 'testnet';
});

test('wallet-status returns ready with orchestrator mocked', async () => {
  // Mock orchestrator
  const originalCreate = orchestratorSingleton.createOrReuseWallet.bind(orchestratorSingleton);
  (orchestratorSingleton as any).createOrReuseWallet = async () => ({
    contractId: 'C000SIMULATEDWALLET',
    walletState: 'ready',
    walletVersion: '1.0.0',
    codeHash: 'abc123',
    lastVerifiedAt: new Date(),
  });

  const app = express();
  const server = await registerRoutes(app);
  const { baseUrl, close } = await startApp(app);
  try {
    const res = await fetch(`${baseUrl}/api/passkey/wallet-status?userId=u1`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.state, 'ready');
    assert.equal(json.contractId, 'C000SIMULATEDWALLET');
  } finally {
    // restore
    (orchestratorSingleton as any).createOrReuseWallet = originalCreate;
    await close();
  }
});

test('reconcile uses storage + orchestrator and returns ready', async () => {
  // Mock storage
  const originalGetByUser = storageSingleton.getUserPasskeysByUserId.bind(storageSingleton);
  const originalGetByCred = storageSingleton.getUserPasskeyByCredentialId.bind(storageSingleton as any);
  (storageSingleton as any).getUserPasskeysByUserId = async () => ([{
    userId: 'u2',
    credentialId: 'cred-xyz',
    publicKey: Buffer.from('pub').toString('base64'),
    counter: 0,
    id: 'id',
    label: null,
    deviceInfo: {},
    createdAt: new Date(),
    lastUsedAt: null,
    revokedAt: null,
  }]);
  (storageSingleton as any).getUserPasskeyByCredentialId = async () => ({
    userId: 'u2', credentialId: 'cred-xyz', publicKey: Buffer.from('pub').toString('base64'), counter: 0,
    id: 'id', label: null, deviceInfo: {}, createdAt: new Date(), lastUsedAt: null, revokedAt: null,
  });

  // Mock orchestrator
  const originalCreate = orchestratorSingleton.createOrReuseWallet.bind(orchestratorSingleton);
  (orchestratorSingleton as any).createOrReuseWallet = async () => ({
    contractId: 'C000SIMULATEDWALLET2',
    walletState: 'ready',
    walletVersion: '1.0.0',
    codeHash: 'def456',
    lastVerifiedAt: new Date(),
  });

  const app = express();
  const server = await registerRoutes(app);
  const { baseUrl, close } = await startApp(app);
  try {
    const res = await fetch(`${baseUrl}/ops/passkey/reconcile`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'u2' })
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.wallet.state, 'ready');
    assert.equal(json.wallet.contractId, 'C000SIMULATEDWALLET2');
  } finally {
    // restore mocks
    (storageSingleton as any).getUserPasskeysByUserId = originalGetByUser;
    (storageSingleton as any).getUserPasskeyByCredentialId = originalGetByCred;
    (orchestratorSingleton as any).createOrReuseWallet = originalCreate;
    await close();
  }
});


