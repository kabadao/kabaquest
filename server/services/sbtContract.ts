import { contract as sc, rpc, Keypair, Networks } from '@stellar/stellar-sdk';
import { basicNodeSigner } from '@stellar/stellar-sdk/minimal/contract';
import { computeTokenId, nowSeconds, randomTxHash, uuidToHex16 } from '../utils/sbt';

export interface MintContractParams {
  eventId: string;
  ownerAddress: string;
  metadataCid: string;
  metadataSha256?: string;
  expectedTokenId?: string;
  contractId?: string;
}

export interface MintContractResult {
  tokenId: string;
  issuedAt: number;
  txHash?: string;
}

export interface RevokeContractParams {
  eventId: string;
  tokenId: string;
  ownerAddress: string;
  reason: string;
  contractId?: string;
}

export interface RevokeContractResult {
  tokenId: string;
  revokedAt: number;
  txHash?: string;
}

export interface SbtContractClient {
  mint(input: MintContractParams): Promise<MintContractResult>;
  revoke(input: RevokeContractParams): Promise<RevokeContractResult>;
  hasClaimed(eventIdHex: string, ownerAddress: string): Promise<boolean>;
  getProof(eventIdHex: string, ownerAddress: string): Promise<{
    tokenId: string;
    metadataCid: string;
    issuedAt: number;
    revoked: boolean;
  }>;
}

export type SbtErrorCode =
  | 'already_claimed'
  | 'metadata_invalid'
  | 'token_not_found'
  | 'unauthorized'
  | 'already_revoked'
  | 'soroban_unavailable'
  | 'soroban_timeout'
  | 'submission_failed'
  | 'simulation_failed'
  | 'decode_failed'
  | 'not_configured'
  | 'unknown';

export class SbtContractError extends Error {
  constructor(
    public readonly code: SbtErrorCode,
    message: string,
    public readonly meta: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'SbtContractError';
  }

  isRetryable(): boolean {
    return this.code === 'soroban_unavailable' || this.code === 'soroban_timeout';
  }
}

class MockSbtContractClient implements SbtContractClient {
  async mint(input: MintContractParams): Promise<MintContractResult> {
    const tokenId =
      input.expectedTokenId ?? computeTokenId(input.eventId, input.ownerAddress);
    return {
      tokenId,
      issuedAt: nowSeconds(),
      txHash: randomTxHash(),
    };
  }

  async revoke(input: RevokeContractParams): Promise<RevokeContractResult> {
    const tokenId = input.tokenId;
    return {
      tokenId,
      revokedAt: nowSeconds(),
      txHash: randomTxHash(),
    };
  }

  async hasClaimed(_eventIdHex: string, _ownerAddress: string): Promise<boolean> {
    // モックでは「不明」を false 扱い
    return false;
  }

  async getProof(eventIdHex: string, ownerAddress: string) {
    const tokenId = computeTokenId(
      // eventIdHex を UUID 風に復元できないためトレース用にダミー
      `${eventIdHex.slice(0, 8)}-${eventIdHex.slice(8, 12)}-${eventIdHex.slice(12, 16)}-${eventIdHex.slice(16, 20)}-${eventIdHex.slice(20)}`,
      ownerAddress,
    );
    return {
      tokenId,
      metadataCid: 'mock-cid',
      issuedAt: nowSeconds(),
      revoked: false,
    };
  }
}

const DEFAULT_RPC_TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [500, 1500];
const CONTRACT_ERROR_CODE_MAP: Record<number, SbtErrorCode> = {
  3: 'already_claimed',
  4: 'metadata_invalid',
  5: 'token_not_found',
  6: 'unauthorized',
  7: 'already_revoked',
};

type ContractClient = Awaited<ReturnType<typeof sc.Client.from>>;

class RpcSbtContractClient implements SbtContractClient {
  private readonly signerKeypair: Keypair;
  private readonly signer;
  private readonly rpcUrl: string;
  private readonly networkPassphrase: string;
  private readonly allowHttp: boolean;
  private readonly timeoutSeconds: number;
  private readonly defaultContractId?: string;
  private readonly clientCache = new Map<string, Promise<ContractClient>>();
  private readonly functionArgCache = new Map<string, Set<string>>();

  constructor() {
    const secret = (process.env.SBT_MINTER_SECRET ?? '').trim();
    if (!secret) {
      throw new SbtContractError('not_configured', 'SBT_MINTER_SECRET is required for on-chain SBT');
    }

    this.signerKeypair = Keypair.fromSecret(secret);
    const expectedAddress = process.env.SBT_MINTER_ADDRESS?.trim();
    if (expectedAddress && expectedAddress !== this.signerKeypair.publicKey()) {
      throw new SbtContractError(
        'not_configured',
        'SBT_MINTER_ADDRESS does not match the derived public key from SBT_MINTER_SECRET',
        {
          expectedAddress,
          derivedAddress: this.signerKeypair.publicKey(),
        },
      );
    }

    this.rpcUrl = process.env.KAS_RPC_URL || 'https://soroban-testnet.stellar.org';
    this.allowHttp = this.rpcUrl.startsWith('http://');

    const network = (process.env.KAS_NETWORK || 'testnet').toLowerCase();
    this.networkPassphrase =
      process.env.KAS_NETWORK_PASSPHRASE ||
      (network === 'testnet' ? 'Test SDF Network ; September 2015' : Networks.PUBLIC);

    this.signer = basicNodeSigner(this.signerKeypair, this.networkPassphrase);

    const timeoutMs = Number(process.env.SBT_RPC_TIMEOUT_MS ?? DEFAULT_RPC_TIMEOUT_MS);
    this.timeoutSeconds = Number.isFinite(timeoutMs)
      ? Math.max(5, Math.round(timeoutMs / 1000))
      : Math.round(DEFAULT_RPC_TIMEOUT_MS / 1000);

    this.defaultContractId = process.env.POAP_SBT_CONTRACT_ID || process.env.SBT_CONTRACT_ID || undefined;
  }

  async mint(input: MintContractParams): Promise<MintContractResult> {
    const contractId = this.resolveContractId(input.contractId);
    const args = await this.buildMintArgs(contractId, input);

    const { result, txHash, createdAt } = await this.callWrite<Buffer | Uint8Array | string>(contractId, 'mint', args);
    const tokenId = bufferToHex(result || input.expectedTokenId || computeTokenId(input.eventId, input.ownerAddress));
    const issuedAt = typeof createdAt === 'number' ? createdAt : nowSeconds();
    return {
      tokenId,
      issuedAt,
      txHash,
    };
  }

  async revoke(input: RevokeContractParams): Promise<RevokeContractResult> {
    const contractId = this.resolveContractId(input.contractId);
    const args = await this.buildRevokeArgs(contractId, input);
    const { txHash, createdAt } = await this.callWrite<unknown>(contractId, 'revoke', args);
    const revokedAt = typeof createdAt === 'number' ? createdAt : nowSeconds();
    return {
      tokenId: input.tokenId,
      revokedAt,
      txHash,
    };
  }

  async hasClaimed(eventIdHex: string, ownerAddress: string): Promise<boolean> {
    const contractId = this.resolveContractId();
    const client = await this.getClient(contractId);
    try {
      const tx = await client.has_claimed({
        event_id: hexToBytes(eventIdHex, 16),
        owner: ownerAddress,
      });
      const { result } = await tx.simulate();
      return Boolean(result);
    } catch (error) {
      throw toSbtContractError(error, 'has_claimed');
    }
  }

  async getProof(eventIdHex: string, ownerAddress: string): Promise<{
    tokenId: string;
    metadataCid: string;
    issuedAt: number;
    revoked: boolean;
  }> {
    const contractId = this.resolveContractId();
    const client = await this.getClient(contractId);
    try {
      const tx = await client.get_proof({
        event_id: hexToBytes(eventIdHex, 16),
        owner: ownerAddress,
      });
      const { result } = await tx.simulate();
      if (!result || typeof result !== 'object') {
        throw new SbtContractError('decode_failed', 'Unexpected get_proof result payload');
      }
      const proof = result as Record<string, unknown>;
      const tokenId = bufferToHex(proof.token_id);
      const metadataCid = String(proof.metadata_cid ?? '');
      const issuedAt = Number(proof.issued_at ?? nowSeconds());
      const revoked = Boolean(proof.revoked ?? false);
      return {
        tokenId,
        metadataCid,
        issuedAt: Number.isFinite(issuedAt) ? issuedAt : nowSeconds(),
        revoked,
      };
    } catch (error) {
      throw toSbtContractError(error, 'get_proof');
    }
  }

  private resolveContractId(contractId?: string): string {
    const resolved = contractId ?? this.defaultContractId;
    if (!resolved) {
      throw new SbtContractError('not_configured', 'POAP_SBT_CONTRACT_ID is required for on-chain SBT');
    }
    return resolved;
  }

  private async callWrite<T>(contractId: string, method: string, args: Record<string, unknown>): Promise<{ result: T; txHash: string; createdAt?: number }> {
    const client = await this.getClient(contractId);
    let tx: any;
    try {
      tx = await client[method](args, { timeoutInSeconds: this.timeoutSeconds });
    } catch (error) {
      throw toSbtContractError(error, `${method}_prepare`);
    }

    try {
      await tx.simulate();
    } catch (error) {
      throw toSbtContractError(error, `${method}_simulation`);
    }

    try {
      const sent = await tx.signAndSend({ force: true });
      const result = sent.result as T;
      const txHash = sent.sendTransactionResponse?.hash ?? randomTxHash();
      const createdAt = sent.getTransactionResponse?.createdAt;
      return {
        result,
        txHash,
        createdAt: typeof createdAt === 'number' ? createdAt : undefined,
      };
    } catch (error) {
      throw toSbtContractError(error, method);
    }
  }

  private async getClient(contractId: string): Promise<ContractClient> {
    if (!this.clientCache.has(contractId)) {
      const promise = sc
        .Client
        .from({
          contractId,
          rpcUrl: this.rpcUrl,
          networkPassphrase: this.networkPassphrase,
          publicKey: this.signerKeypair.publicKey(),
          signTransaction: this.signer.signTransaction,
          signAuthEntry: this.signer.signAuthEntry,
          allowHttp: this.allowHttp,
        })
        .catch((error) => {
          this.clientCache.delete(contractId);
          throw toSbtContractError(error, 'client_init');
        }) as Promise<ContractClient>;
      this.clientCache.set(contractId, promise);
    }
    return this.clientCache.get(contractId)!;
  }

  private async buildMintArgs(contractId: string, input: MintContractParams): Promise<Record<string, unknown>> {
    const argNames = await this.getFunctionArgNames(contractId, 'mint');
    const args: Record<string, unknown> = {
      caller: this.signerKeypair.publicKey(),
      event_id: hexToBytes(uuidToHex16(input.eventId), 16),
      owner: input.ownerAddress,
      metadata_cid: input.metadataCid,
    };

    if (input.metadataSha256 && argNames.has('metadata_sha256')) {
      args.metadata_sha256 = input.metadataSha256;
    }

    if (input.expectedTokenId && argNames.has('expected_token_id')) {
      args.expected_token_id = hexToBytes(input.expectedTokenId, 32);
    }

    return args;
  }

  private async buildRevokeArgs(contractId: string, input: RevokeContractParams): Promise<Record<string, unknown>> {
    const argNames = await this.getFunctionArgNames(contractId, 'revoke');
    const args: Record<string, unknown> = {
      caller: this.signerKeypair.publicKey(),
      event_id: hexToBytes(uuidToHex16(input.eventId), 16),
      token_id: hexToBytes(input.tokenId, 32),
      owner: input.ownerAddress,
    };

    if (argNames.has('reason')) {
      args.reason = input.reason;
    }

    return args;
  }

  private async getFunctionArgNames(contractId: string, functionName: string): Promise<Set<string>> {
    const cacheKey = `${contractId}:${functionName}`;
    if (this.functionArgCache.has(cacheKey)) {
      return this.functionArgCache.get(cacheKey)!;
    }

    const client = await this.getClient(contractId);
    try {
      const func = client.spec.getFunc(functionName);
      const names = func
        .inputs()
        .map((input: any) => {
          const raw = typeof input.name === 'function' ? input.name() : input.name;
          return typeof raw === 'string' ? raw : raw?.toString?.() ?? '';
        })
        .filter(Boolean)
        .map((name: string) => name.toLowerCase());
      const nameSet = new Set(names);
      this.functionArgCache.set(cacheKey, nameSet);
      return nameSet;
    } catch (error) {
      throw toSbtContractError(error, `${functionName}_spec_lookup`);
    }
  }
}

export function createSbtContractClient(): SbtContractClient {
  const onchain = String(process.env.SBT_ONCHAIN ?? 'false').toLowerCase() === 'true';
  if (!onchain) {
    return new MockSbtContractClient();
  }

  try {
    return new RpcSbtContractClient();
  } catch (error) {
    console.error('[SBT] failed to initialise RPC client, falling back to mock', error);
    return new MockSbtContractClient();
  }
}

function bufferToHex(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return /^[0-9a-fA-F]+$/.test(trimmed) ? trimmed.toLowerCase() : Buffer.from(trimmed).toString('hex');
  }
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    return Buffer.from(value).toString('hex');
  }
  if (Array.isArray(value)) {
    return Buffer.from(value as any).toString('hex');
  }
  if (!value) {
    return '';
  }
  return Buffer.from(String(value)).toString('hex');
}

function hexToBytes(hex: string, expectedLength: number): Buffer {
  const normalized = (hex ?? '').replace(/0x/i, '').replace(/-/g, '').trim().toLowerCase();
  if (!normalized || normalized.length !== expectedLength * 2) {
    throw new SbtContractError('simulation_failed', `Expected ${expectedLength} bytes hex string, received "${hex}"`);
  }
  return Buffer.from(normalized, 'hex');
}

function toSbtContractError(error: unknown, context = 'unknown'): SbtContractError {
  if (error instanceof SbtContractError) {
    return error;
  }

  const meta: Record<string, unknown> = { context };
  const message = error instanceof Error ? error.message : String(error ?? 'unknown error');
  meta.rawMessage = message;

  const codeFromMessage = extractCodeFromMessage(message);
  if (error && typeof error === 'object') {
    const maybeCode = (error as any).code;
    if (typeof maybeCode === 'string') {
      meta.rpcCode = maybeCode;
      if (!codeFromMessage) {
        const normalized = maybeCode.toLowerCase();
        if (normalized.includes('timeout')) {
          return new SbtContractError('soroban_timeout', message, meta);
        }
        if (normalized.includes('unavailable')) {
          return new SbtContractError('soroban_unavailable', message, meta);
        }
      }
    }
    const response = (error as any).response;
    if (response?.hash) {
      meta.txHash = response.hash;
    }
  }

  if (codeFromMessage) {
    return new SbtContractError(codeFromMessage, message, meta);
  }

  return new SbtContractError('unknown', message, meta);
}

function extractCodeFromMessage(message: string): SbtErrorCode | null {
  if (!message) return null;
  const contractMatch = message.match(/Error\(Contract,\s*#(\d+)\)/i);
  if (contractMatch) {
    const code = Number(contractMatch[1]);
    if (Number.isInteger(code) && code in CONTRACT_ERROR_CODE_MAP) {
      return CONTRACT_ERROR_CODE_MAP[code as keyof typeof CONTRACT_ERROR_CODE_MAP];
    }
  }

  const lower = message.toLowerCase();
  if (lower.includes('alreadyclaimed') || lower.includes('already claimed')) {
    return 'already_claimed';
  }
  if (lower.includes('notauthorized') || lower.includes('not authorized') || lower.includes('unauthorized')) {
    return 'unauthorized';
  }
  if (lower.includes('metadata') && lower.includes('invalid')) {
    return 'metadata_invalid';
  }
  if (lower.includes('token_not_found') || lower.includes('token not found')) {
    return 'token_not_found';
  }
  if (lower.includes('alreadyrevoked')) {
    return 'already_revoked';
  }
  if (lower.includes('try again later') || lower.includes('connection refused') || lower.includes('network error')) {
    return 'soroban_unavailable';
  }
  if (lower.includes('timed out') || lower.includes('timeout')) {
    return 'soroban_timeout';
  }
  if (lower.includes('simulation_failed') || lower.includes('simulate')) {
    return 'simulation_failed';
  }
  if (lower.includes('submission_failed')) {
    return 'submission_failed';
  }
  return null;
}

export const SBT_RETRY_DELAYS_MS = RETRY_DELAYS_MS;
