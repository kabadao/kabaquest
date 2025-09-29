import { describe, expect, it } from 'bun:test';

const resetEnv = (keys: string[]) => {
  for (const key of keys) {
    delete process.env[key];
  }
};

describe('passkeyFactoryService', () => {
  const envKeys = [
    'STELLAR_RPC_URL',
    'PASSKEY_NETWORK_PASSPHRASE',
    'PASSKEY_POLICY_CONTRACT_ID',
    'PASSKEY_SMART_WALLET_CONTRACT_ID',
    'PASSKEY_SMART_WALLET_WASM_HASH',
    'PASSKEY_FACTORY_CONTRACT_ID',
  ];

  it('loads config from environment variables', async () => {
    resetEnv(envKeys);
    process.env.STELLAR_RPC_URL = 'https://example-rpc.test';
    process.env.PASSKEY_NETWORK_PASSPHRASE = 'Test Network Passphrase';
    process.env.PASSKEY_POLICY_CONTRACT_ID = 'CABCDEFGH234567890123456789012345678901234567890123456';
    process.env.PASSKEY_SMART_WALLET_CONTRACT_ID = 'CIJKLMNOPQRST2345678901234567890123456789012345678901';
    process.env.PASSKEY_FACTORY_CONTRACT_ID = 'CFactoryContract234567890123456789012345678901234567890';
    process.env.PASSKEY_SMART_WALLET_WASM_HASH = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    const module = await import(`../services/passkeyFactoryService.ts?ts=${Date.now()}`);
    const service = module.passkeyFactoryService;
    const config = service.getConfig();

    expect(config.rpcUrl).toBe('https://example-rpc.test');
    expect(config.networkPassphrase).toBe('Test Network Passphrase');
    expect(config.policyContractId).toBe(process.env.PASSKEY_POLICY_CONTRACT_ID);
    expect(config.smartWalletContractId).toBe(process.env.PASSKEY_SMART_WALLET_CONTRACT_ID);
    expect(config.factoryContractId).toBe(process.env.PASSKEY_FACTORY_CONTRACT_ID);
    expect(config.smartWalletWasmHash).toBe(process.env.PASSKEY_SMART_WALLET_WASM_HASH);

    resetEnv(envKeys);
  });
});
