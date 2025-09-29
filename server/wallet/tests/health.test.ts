import assert from 'node:assert/strict';
import { test } from 'node:test';
import { healthCheckService } from '../health';

test('verifySignerRegistration handles rpc errors gracefully', async () => {
  const res = await healthCheckService.verifySignerRegistration('C000INVALID', 'deadbeef');
  assert.equal(res.success, false);
  // reason may be rpc_error or view_missing depending on CLI presence
  assert.ok(['rpc_error', 'view_missing', 'unknown', undefined].includes(res.reason as any));
});

