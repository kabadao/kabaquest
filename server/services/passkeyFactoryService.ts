import { Client as SmartWalletClient, SmartWalletClientOptions } from '@passkey-bindings/smart-wallet';
import { Client as FactoryClient } from 'passkey-kit-sdk';

interface FactoryConfig {
  rpcUrl: string;
  networkPassphrase: string;
  policyContractId: string;
  smartWalletContractId: string;
  smartWalletWasmHash: string | null;
  factoryContractId: string;
}

class PasskeyFactoryService {
  private config: FactoryConfig;
  private readonly debugEnabled: boolean;

  constructor() {
    this.debugEnabled = this.shouldDebug();
    const rpcUrl = process.env.STELLAR_RPC_URL || process.env.PASSKEY_RPC_URL || 'https://soroban-testnet.stellar.org';
    const networkPassphrase = process.env.PASSKEY_NETWORK_PASSPHRASE || process.env.PASSKEY_NETWORK || 'Test SDF Network ; September 2015';
    const policyContractId = process.env.PASSKEY_POLICY_CONTRACT_ID || '';
    const smartWalletContractId = process.env.PASSKEY_SMART_WALLET_CONTRACT_ID || '';
    const factoryContractId = process.env.PASSKEY_FACTORY_CONTRACT_ID || smartWalletContractId;
    const smartWalletWasmHash = process.env.PASSKEY_SMART_WALLET_WASM_HASH || null;

    if (!policyContractId || !smartWalletContractId) {
      throw new Error('Passkey factory env is misconfigured: policy or smart wallet contract ID missing.');
    }

    this.config = {
      rpcUrl,
      networkPassphrase,
      policyContractId,
      smartWalletContractId,
      smartWalletWasmHash,
      factoryContractId,
    };

    this.maybeLogConfig('initialized');
  }

  getConfig(): FactoryConfig {
    this.maybeLogConfig('getConfig');
    return this.config;
  }

  private shouldDebug(): boolean {
    const primaryFlag = (process.env.PASSKEY_DEBUG || process.env.PASSKEY_FACTORY_DEBUG || '').toLowerCase();
    const logLevel = (process.env.LOG_LEVEL || '').toLowerCase();
    return primaryFlag === 'true' || logLevel === 'debug';
  }

  private maybeLogConfig(phase: 'initialized' | 'getConfig') {
    if (!this.debugEnabled) return;
    const { policyContractId, smartWalletContractId, factoryContractId, smartWalletWasmHash } = this.config;
    console.debug('[PasskeyFactoryService]', phase, {
      policyContractId,
      smartWalletContractId,
      factoryContractId,
      smartWalletWasmHash,
    });
  }

  createSmartWalletClient(partial?: Omit<SmartWalletClientOptions, 'contractId' | 'rpcUrl' | 'networkPassphrase'>): SmartWalletClient {
    const options: SmartWalletClientOptions = {
      rpcUrl: this.config.rpcUrl,
      networkPassphrase: this.config.networkPassphrase,
      contractId: this.config.smartWalletContractId,
      ...partial,
    };
    return new SmartWalletClient(options);
  }

  createFactoryClient(options: { publicKey?: string; secretKey?: string } = {}): FactoryClient {
    return new FactoryClient({
      contractId: this.config.factoryContractId,
      networkPassphrase: this.config.networkPassphrase,
      rpcUrl: this.config.rpcUrl,
      publicKey: options.publicKey,
      secretKey: options.secretKey,
    });
  }
}

export const passkeyFactoryService = new PasskeyFactoryService();
