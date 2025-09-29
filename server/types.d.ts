declare module 'passkey-kit-sdk' {
  export type SignerExpiration = readonly [number?];
  export type SignerLimits = readonly [unknown?];
  export type SignerStorage = { tag: 'Persistent'; values: undefined } | { tag: 'Temporary'; values: undefined };
  export type Signer =
    | { tag: 'Policy'; values: [string, SignerExpiration, SignerLimits, SignerStorage] }
    | { tag: 'Ed25519'; values: [Buffer, SignerExpiration, SignerLimits, SignerStorage] }
    | { tag: 'Secp256r1'; values: [Buffer, Buffer, SignerExpiration, SignerLimits, SignerStorage] };

  export interface ClientOptions {
    contractId: string;
    rpcUrl: string;
    networkPassphrase: string;
    publicKey?: string;
    secretKey?: string;
    signTransaction?: (xdr: string, opts?: { networkPassphrase?: string; address?: string }) => Promise<{ signedTxXdr: string }>;
    signAuthEntry?: (entry: string) => Promise<{ signedAuthEntry: string }>;
    allowHttp?: boolean;
    errorTypes?: Record<number, { message: string }>;
  }

  export interface MethodOptions {
    fee?: string;
    timeoutInSeconds?: number;
    simulate?: boolean;
  }

  export interface AssembledTransaction<T = any> {
    result: T;
    signAndSend(options?: { force?: boolean }): Promise<unknown>;
  }

  export class Client {
    constructor(options: ClientOptions);
    readonly options: ClientOptions;
    static deploy<T = Client>(
      args: Record<string, any> | null,
      options: MethodOptions & Omit<ClientOptions, 'contractId'> & {
        wasmHash: Buffer | string;
        salt?: Buffer | Uint8Array;
        format?: 'hex' | 'base64';
        address?: string;
      },
    ): Promise<AssembledTransaction<T>>;
  }
}

declare module '@simplewebauthn/server/helpers' {
  export function decodeCredentialPublicKey(publicKey: Uint8Array): Map<number, Uint8Array>;
}
