import { z } from 'zod';
import { apiRequest } from './queryClient';

const balanceSchema = z.object({
  walletAddress: z.string(),
  minimumAmountKas: z.string(),
  adminAddress: z.string(),
  tokenContractId: z.string(),
  sponsorAddress: z.string().min(1),
  balanceKas: z.string(),
  lastReturn: z
    .object({
      id: z.string(),
      amountKas: z.string().optional(),
      status: z.enum(['pending', 'confirmed', 'failed']),
      txHash: z.string().nullable().optional(),
      createdAt: z.string(),
    })
    .nullable()
    .optional(),
});

export type BalanceResponse = z.infer<typeof balanceSchema>;

export async function fetchBalance(participantId?: string): Promise<BalanceResponse> {
  const query = participantId ? `?participantId=${encodeURIComponent(participantId)}` : '';
  const res = await apiRequest('GET', `/api/token-return/balance${query}`);
  const json = await res.json();
  return balanceSchema.parse(json);
}

const transferSchema = z.object({
  ok: z.literal(true),
  transaction: z.object({
    id: z.string(),
    amount: z.string(),
    transactionHash: z.string().nullable().optional(),
    status: z.enum(['pending', 'confirmed', 'failed']),
    createdAt: z.string().optional(),
  }),
});

export type TransferResponse = z.infer<typeof transferSchema>;

export async function postTransfer(params: { participantId?: string; amountKas: string; signedInvocation: unknown; memo?: string | null }): Promise<TransferResponse> {
  const res = await apiRequest('POST', '/api/token-return/transfer', params);
  const json = await res.json();
  return transferSchema.parse(json);
}

const historySchema = z.object({
  logs: z.array(
    z.object({
      id: z.string(),
      amountKas: z.string().optional(),
      status: z.enum(['pending', 'confirmed', 'failed']),
      txHash: z.string().nullable().optional(),
      createdAt: z.string(),
      metadata: z.any().optional(),
    })
  ),
});

export type HistoryResponse = z.infer<typeof historySchema>;

export async function fetchHistory(participantId?: string, limit = 10): Promise<HistoryResponse> {
  const query = new URLSearchParams();
  if (participantId) query.set('participantId', participantId);
  query.set('limit', String(limit));
  const res = await apiRequest('GET', `/api/token-return/history?${query.toString()}`);
  const json = await res.json();
  return historySchema.parse(json);
}
