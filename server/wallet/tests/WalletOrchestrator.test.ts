import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computePasskeyIdHash, computeSalt } from '../WalletOrchestrator';

test('computePasskeyIdHash is stable for same credentialId', () => {
  const id = 'cred-123';
  const a = computePasskeyIdHash(id);
  const b = computePasskeyIdHash(id);
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
});

test('computeSalt includes rpId and userId and network', () => {
  process.env.KAS_NETWORK = 'testnet';
  const salt1 = computeSalt('localhost', 'user-1');
  const salt2 = computeSalt('localhost', 'user-2');
  const salt3 = computeSalt('example.com', 'user-1');
  assert.notEqual(salt1, salt2);
  assert.notEqual(salt1, salt3);
  assert.match(salt1, /^[0-9a-f]{64}$/);
});

