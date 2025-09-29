// Temporary placeholder for Smart Wallet bindings.
// Replace with generated code via:
//   bun run generate:bindings

export interface SmartWalletClientOptions {
  rpcUrl: string;
  networkPassphrase: string;
  contractId: string;
  publicKey?: string;
  secretKey?: string;
}

export class Client {
  contractId: string;
  constructor(public readonly options: SmartWalletClientOptions) {
    this.contractId = options.contractId;
  }

  // placeholder methods
  async add_signer(): Promise<void> {
    throw new Error('Smart Wallet bindings not generated. Run `bun run generate:bindings`.');
  }
}

export type Signer = unknown;
