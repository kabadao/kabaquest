import { withAdminAuth } from './adminAuth';

export class KasClaimApiError extends Error {
  constructor(
    message: string,
    public readonly reason: string | null,
    public readonly meta: Record<string, unknown> | null,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'KasClaimApiError';
  }
}

export type ClaimResponse = {
  ok: boolean;
  eventId: string;
  participantId: string;
  walletAddress: string;
  amount: string;
  txHash: string;
  createdAt: string;
  transactionId?: string;
};

export async function claimKas(params: {
  walletAddress: string;
  eventId?: string;
  amount?: string;
}): Promise<ClaimResponse> {
  const res = await fetch('/api/kas/claim', withAdminAuth({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  }));
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const reason = typeof err?.reason === 'string' ? err.reason : null;
    const meta = err && typeof err.meta === 'object' && err.meta !== null ? (err.meta as Record<string, unknown>) : null;
    const message = typeof err?.message === 'string'
      ? err.message
      : reason
        ? `claim_failed:${reason}`
        : typeof err?.error === 'string'
          ? err.error
          : `claim_failed(${res.status})`;
    throw new KasClaimApiError(message, reason, meta, res.status);
  }
  return res.json();
}

export async function getKasDebug(): Promise<{ controllerId: string | null; defaultEventId: string | null; clientMode: string }> {
  const res = await fetch('/api/kas/debug', withAdminAuth());
  if (!res.ok) {
    throw new Error(`failed_to_fetch_debug(${res.status})`);
  }
  return res.json();
}

export type FaucetLog = {
  id: string;
  eventParticipantId: string;
  amount: string;
  txHash: string;
  status: 'pending' | 'confirmed' | 'failed';
  createdAt: string;
};

export async function getKasLogs(limit = 10): Promise<FaucetLog[]> {
  const res = await fetch(`/api/kas/logs?limit=${limit}`, withAdminAuth());
  if (!res.ok) throw new Error(`failed_to_fetch_logs(${res.status})`);
  const data = await res.json();
  return (data?.logs ?? []).map((x: any) => ({
    ...x,
    createdAt: new Date(x.createdAt).toISOString(),
  }));
}

export type ReturnLogMetadata = {
  mode?: string;
  status?: string;
  errorCode?: string;
  message?: string;
  rawResponse?: string;
  ledger?: number;
  kasTimestamp?: number;
  rpcHash?: string;
  [key: string]: unknown;
} | null;

export type ReturnLog = {
  id: string;
  eventParticipantId: string;
  amount: string;
  status: 'pending' | 'confirmed' | 'failed';
  txHash: string | null;
  fromAddress: string;
  toAddress: string;
  createdAt: string;
  memo?: string | null;
  metadata?: ReturnLogMetadata;
};

export async function getReturnLogs(limit = 10): Promise<ReturnLog[]> {
  const res = await fetch(`/api/kas/return-logs?limit=${limit}`, withAdminAuth());
  if (!res.ok) throw new Error(`failed_to_fetch_return_logs(${res.status})`);
  const data = await res.json();
  return (data?.logs ?? []).map((x: any) => ({
    id: x.id,
    eventParticipantId: x.eventParticipantId,
    amount: typeof x.amount === 'string' ? x.amount : String(x.amount ?? '0'),
    status: x.status,
    txHash: x.txHash ?? null,
    fromAddress: x.fromAddress,
    toAddress: x.toAddress,
    createdAt: new Date(x.createdAt).toISOString(),
    memo: x.memo ?? null,
    metadata: x.metadata ?? null,
  }));
}

export async function setFaucetConfig(params: { eventId: string; amountKas: string; cooldownSecs: number; enabled: boolean }) {
  const res = await fetch('/api/kas/faucet-config', withAdminAuth({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  }));
  if (!res.ok) throw new Error((await res.json().catch(()=>({}))).error || `faucet_config_failed(${res.status})`);
  return res.json();
}

export async function removeFaucetConfig(params: { eventId: string }) {
  const res = await fetch('/api/kas/faucet-config', withAdminAuth({
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  }));
  if (!res.ok) throw new Error((await res.json().catch(()=>({}))).error || `remove_faucet_config_failed(${res.status})`);
  return res.json();
}
