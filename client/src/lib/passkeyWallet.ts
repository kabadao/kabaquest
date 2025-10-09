import { PasskeyKit, SACClient } from 'passkey-kit';
import { Buffer } from 'buffer';

if (typeof window !== 'undefined' && !(window as any).Buffer) {
  (window as any).Buffer = Buffer;
}

const RPC_URL = import.meta.env.VITE_STELLAR_RPC_URL ?? 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE =
  import.meta.env.VITE_STELLAR_NETWORK_PASSPHRASE ?? 'Test SDF Network ; September 2015';
const WALLET_WASM_HASH = import.meta.env.VITE_PASSKEY_WALLET_WASM_HASH ?? '';
const DEFAULT_SPONSOR_ADDRESS = (import.meta.env.VITE_KAS_SPONSOR_ADDRESS ?? '').trim();
// サブドメイン対応：kabadao.com全体で統一
const getRpId = (hostname: string): string => {
  // 環境変数が設定されている場合はそれを使用
  if (import.meta.env.VITE_PASSKEY_RP_ID) {
    return import.meta.env.VITE_PASSKEY_RP_ID;
  }
  
  // kabadao.comのサブドメインの場合はメインドメインを使用
  if (hostname.endsWith('.kabadao.com')) {
    return 'kabadao.com';
  }
  
  // その他の場合はhostnameをそのまま使用
  return hostname;
};

const RP_ID = getRpId(window.location.hostname);

// デバッグ用ログ（本番環境では削除予定）
if (typeof window !== 'undefined') {
  console.log('PasskeyWallet RP_ID:', RP_ID);
  console.log('VITE_PASSKEY_RP_ID:', import.meta.env.VITE_PASSKEY_RP_ID);
  console.log('window.location.hostname:', window.location.hostname);
}

export function isPasskeyWalletConfigured(): boolean {
  return Boolean(WALLET_WASM_HASH && WALLET_WASM_HASH !== '');
}

let passkeyAccount: any | null = null;
let connectedWalletId: string | null = null;
const sacClients = new Map<string, any>();

function requirePasskeyAccount(): any {
  if (!isPasskeyWalletConfigured()) {
    throw new Error('passkey_wallet_not_configured');
  }
  if (!passkeyAccount) {
    passkeyAccount = new PasskeyKit({
      rpcUrl: RPC_URL,
      networkPassphrase: NETWORK_PASSPHRASE,
      walletWasmHash: WALLET_WASM_HASH,
    });
  }
  return passkeyAccount;
}

async function ensureWalletConnected(params: { credentialId: string; walletContractId: string }) {
  const account = requirePasskeyAccount();
  if (connectedWalletId === params.walletContractId) {
    return account;
  }

  await account.connectWallet({
    keyId: params.credentialId,
    rpId: RP_ID,
    getContractId: async () => params.walletContractId,
  });
  connectedWalletId = params.walletContractId;
  return account;
}

function resolveSponsorAddress(explicit?: string): string {
  const candidate = (explicit ?? '').trim() || DEFAULT_SPONSOR_ADDRESS;
  if (!candidate) {
    throw new Error('sponsor_address_missing');
  }
  return candidate;
}

function getSacClient(contractId: string, sponsorAddress: string) {
  const normalizedSponsor = sponsorAddress.trim();
  const cacheKey = `${normalizedSponsor}:${contractId}`;
  if (!sacClients.has(cacheKey)) {
    const factory = new SACClient({
      rpcUrl: RPC_URL,
      networkPassphrase: NETWORK_PASSPHRASE,
      signerPublicKey: normalizedSponsor,
    });
    sacClients.set(cacheKey, factory.getSACClient(contractId));
  }
  return sacClients.get(cacheKey)!;
}

function toBigIntAmount(minimal: string): bigint {
  try {
    return BigInt(minimal);
  } catch {
    throw new Error('invalid_amount_minimal');
  }
}

export type SignedSorobanInvocation = {
  tx: string;
  simulationResult: {
    auth: string[];
    retval?: string;
    events?: string[];
    [key: string]: unknown;
  };
  simulationTransactionData: string;
  [key: string]: unknown;
};

export async function buildSignedInvocation(params: {
  credentialId: string;
  walletContractId: string;
  tokenContractId: string;
  toAddress: string;
  amountMinimal: string;
  sponsorAddress?: string;
}): Promise<SignedSorobanInvocation> {
  const account = await ensureWalletConnected({
    credentialId: params.credentialId,
    walletContractId: params.walletContractId,
  });

  const sponsorAddress = resolveSponsorAddress(params.sponsorAddress);
  const tokenClient = getSacClient(params.tokenContractId, sponsorAddress);
  const assembled = await tokenClient.transfer(
    {
      from: params.walletContractId,
      to: params.toAddress,
      amount: toBigIntAmount(params.amountMinimal),
    },
    { simulate: true },
  );

  await account.sign(assembled, { keyId: params.credentialId, rpId: RP_ID });
  const serialized = assembled.toJSON();
  const payload = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
  if (!payload || typeof payload.tx !== 'string') {
    throw new Error('transfer_build_failed');
  }
  return payload;
}
