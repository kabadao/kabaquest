import { nowSeconds, randomTxHash, uuidToHex16 } from '../utils/sbt';
import { contract as sc, rpc, Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import {
  Account,
  Contract as SorobanContract,
  Address as SorobanAddress,
  Memo,
  nativeToScVal,
  xdr,
} from '@stellar/stellar-base';
import { basicNodeSigner } from '@stellar/stellar-sdk/minimal/contract';
import { spawnSync } from 'node:child_process';
import BigNumber from 'bignumber.js';
import {
  getLaunchtubeConfig,
  getResolvedSubmissionMode,
  getResolvedSubmissionModeSource,
} from '../config/tokenReturn';

const KAS_RPC_DEBUG = process.env.TOKEN_RETURN_DEBUG === 'true';
const kasDebugLog = (...args: unknown[]) => {
  if (KAS_RPC_DEBUG) {
    console.debug('[kas][rpc-debug]', ...args);
  }
};

export interface ClaimParams {
  eventId: string;
  recipientAddress: string;
  amount?: string; // KAS units with 7 decimals, e.g. "30.0000000"
}

export interface ClaimResult {
  txHash: string;
  timestamp: number; // seconds
  amount: string; // KAS units with 7 decimals
  ledger?: number | null;
  mode?: string;
  rawResponse?: unknown;
}

export interface KasContractClient {
  claim(input: ClaimParams): Promise<ClaimResult>;
  /**
   * Transfer KAS from a participant's contract wallet to an external address (admin)
   * amountKas: decimal string with 7 digits (e.g. "1.5000000")
   */
  transferFromWallet(input: {
    fromContractId: string;
    toAddress: string;
    amountKas: string;
    memo?: string | null;
    signedXdr?: string | null;
    signedPayload?: { func: string; auth: string[] } | null;
    signedInvocation?: Record<string, unknown> | null;
  }): Promise<ClaimResult>;
  setFaucetConfig(input: { eventId: string; amountMinimal: string | number | bigint; cooldownSecs: number; enabled: boolean; caller: string }): Promise<{ txHash?: string; timestamp: number }>;
  removeFaucetConfig(input: { eventId: string; caller: string }): Promise<{ txHash?: string; timestamp: number }>;
}

export class KasTransferError extends Error {
  constructor(public readonly code: string, message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'KasTransferError';
  }
}

export class KasClaimError extends Error {
  constructor(
    message: string,
    public readonly reason: string | null,
    public readonly meta: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'KasClaimError';
  }
}

const KAS_ERROR_CODE_MAP: Record<string, string> = {
  '1': 'not_initialized',
  '2': 'init_immutable_mismatch',
  '3': 'unauthorized',
  '4': 'not_configured',
  '5': 'cooldown_active',
  '6': 'emergency_stop_global',
  '7': 'emergency_stop_event',
  '8': 'insufficient_allowance',
  '9': 'invalid_config',
};

const DEFAULT_RPC_POLL_INTERVAL_MS = 400;
const DEFAULT_RPC_TIMEOUT_MS = 4000;

type RpcTransferMode = 'rpc' | 'launchtube';

type SerializedSendResponse = {
  status: rpc.Api.SendTransactionStatus;
  hash: string;
  latestLedger: number;
  latestLedgerCloseTime: number;
  errorResultXdr?: string;
  diagnosticEventsXdr?: string[];
};

type SerializedGetTransactionResponse = Record<string, unknown> & {
  status: rpc.Api.GetTransactionStatus;
};

type RpcSubmissionSummary = {
  txHash: string;
  ledger: number | null;
  raw: {
    sendTransaction: SerializedSendResponse;
    getTransaction?: SerializedGetTransactionResponse;
    finalCheckAttempted?: boolean;
    finalCheckError?: ReturnType<typeof serializeError>;
  };
};

export async function submitSignedXdrViaRpc(
  server: rpc.Server,
  signedXdr: string,
  options: { pollIntervalMs?: number; timeoutMs?: number } = {},
): Promise<RpcSubmissionSummary> {
  const pollIntervalMs = sanitizePositiveInt(options.pollIntervalMs, DEFAULT_RPC_POLL_INTERVAL_MS);
  const timeoutMs = sanitizePositiveInt(options.timeoutMs, DEFAULT_RPC_TIMEOUT_MS);

  let sendResponse: rpc.Api.SendTransactionResponse;
  try {
    sendResponse = await server.sendTransaction({
      toXDR: () => signedXdr,
    } as any);
  } catch (error) {
    throw new KasTransferError('soroban_unavailable', 'Failed to send transaction to Soroban RPC', {
      error: serializeError(error),
    });
  }

  const raw: RpcSubmissionSummary['raw'] = {
    sendTransaction: serializeSendTransactionResponse(sendResponse),
  };

  const txHash = sendResponse.hash;
  if (!txHash) {
    throw new KasTransferError('submission_failed', 'Soroban RPC response missing transaction hash', raw);
  }

  if (sendResponse.status === 'ERROR') {
    throw new KasTransferError('submission_failed', 'Soroban RPC rejected the transaction', raw);
  }

  if (sendResponse.status === 'TRY_AGAIN_LATER') {
    throw new KasTransferError('soroban_unavailable', 'Soroban RPC asked to retry later', raw);
  }

  const deadline = Date.now() + timeoutMs;
  let lastGetResponse: rpc.Api.GetTransactionResponse | undefined;

  while (Date.now() <= deadline) {
    try {
      const response = await server.getTransaction(txHash);
      lastGetResponse = response;
      raw.getTransaction = serializeGetTransactionResponse(response);

      if (response.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return {
          txHash,
          ledger: response.ledger,
          raw,
        };
      }

      if (response.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new KasTransferError('submission_failed', 'Soroban transaction execution failed', raw);
      }
    } catch (error) {
      if (error instanceof KasTransferError) {
        throw error;
      }
      throw new KasTransferError('soroban_unavailable', 'Failed to fetch transaction status from Soroban RPC', {
        error: serializeError(error),
        hash: txHash,
      });
    }

    if (pollIntervalMs > 0) {
      await delay(pollIntervalMs);
    }
  }

  if (!lastGetResponse) {
    raw.finalCheckAttempted = true;
    try {
      if (pollIntervalMs > 0) {
        await delay(Math.min(pollIntervalMs, 1000));
      }
      const finalResponse = await server.getTransaction(txHash);
      raw.getTransaction = serializeGetTransactionResponse(finalResponse);
      if (finalResponse.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return {
          txHash,
          ledger: finalResponse.ledger,
          raw,
        };
      }
      if (finalResponse.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new KasTransferError('submission_failed', 'Soroban transaction execution failed', raw);
      }
    } catch (error) {
      if (error instanceof KasTransferError) {
        throw error;
      }
      raw.finalCheckError = serializeError(error);
    }
  }

  if (lastGetResponse) {
    raw.getTransaction = serializeGetTransactionResponse(lastGetResponse);
  }

  throw new KasTransferError('soroban_timeout', 'Timed out waiting for Soroban transaction confirmation', raw);
}

function extractClaimErrorInfo(raw: string): { reason: string | null; meta: Record<string, unknown> } {
  const info: { reason: string | null; meta: Record<string, unknown> } = {
    reason: null,
    meta: { rawMessage: raw },
  };

  const reasonMatch = raw.match(/reason:\s*([a-z0-9_]+)/i);
  if (reasonMatch) {
    info.reason = reasonMatch[1].toLowerCase();
  }

  const codeMatch = raw.match(/Error\(Contract,\s*#(\d+)\)/);
  if (!info.reason && codeMatch) {
    const mapped = KAS_ERROR_CODE_MAP[codeMatch[1]];
    if (mapped) {
      info.reason = mapped;
    }
    info.meta.contractErrorCode = codeMatch[1];
  }

  const retryMatch = raw.match(/retry_after_secs:\s*(\d+)/i);
  if (retryMatch) {
    const retryAfter = Number(retryMatch[1]);
    if (Number.isFinite(retryAfter)) {
      info.meta.retryAfterSeconds = retryAfter;
    }
  }

  const participantMatch = raw.match(/participant:\s*([A-Z0-9]{56})/i);
  if (participantMatch) {
    info.meta.participant = participantMatch[1];
  }

  const timestampMatch = raw.match(/timestamp:\s*(\d{6,})/);
  if (timestampMatch) {
    const ts = Number(timestampMatch[1]);
    if (Number.isFinite(ts)) {
      info.meta.timestamp = ts;
    }
  }

  return info;
}

function toKasClaimError(error: unknown, fallbackMessage = 'claim_failed'): KasClaimError {
  if (error instanceof KasClaimError) {
    return error;
  }
  const message = error instanceof Error ? error.message : String(error ?? 'unknown error');
  const info = extractClaimErrorInfo(message);
  return new KasClaimError(info.reason ? `${fallbackMessage}:${info.reason}` : fallbackMessage, info.reason, info.meta);
}

class MockKasContractClient implements KasContractClient {
  async claim(input: ClaimParams): Promise<ClaimResult> {
    const amt = input.amount ?? (process.env.DEFAULT_KAS_FAUCET_AMOUNT ?? '30.0000000');
    return {
      txHash: randomTxHash(),
      timestamp: nowSeconds(),
      amount: normalizeAmount(amt),
    };
  }

  async transferFromWallet(_input: { fromContractId: string; toAddress: string; amountKas: string; memo?: string | null; signedXdr?: string | null; signedPayload?: { func: string; auth: string[] } | null; signedInvocation?: Record<string, unknown> | null }): Promise<ClaimResult> {
    return {
      txHash: randomTxHash(),
      timestamp: nowSeconds(),
      amount: normalizeAmount(_input.amountKas),
    };
  }

  async setFaucetConfig(_input: { eventId: string; amountMinimal: string | number | bigint; cooldownSecs: number; enabled: boolean; caller: string }) {
    return { timestamp: nowSeconds(), txHash: randomTxHash() };
  }

  async removeFaucetConfig(_input: { eventId: string; caller: string }) {
    return { timestamp: nowSeconds(), txHash: randomTxHash() };
  }
}

function normalizeAmount(amount: string): string {
  // Ensure 7 decimal places
  const num = Number(amount);
  if (!Number.isFinite(num)) return '30.0000000';
  return num.toFixed(7);
}

export function createKasContractClient(): KasContractClient {
  const mode = resolveKasClientMode();
  if (mode === 'cli') {
    return new CliKasContractClient();
  }
  if (mode === 'mock') {
    return new MockKasContractClient();
  }
  if (mode === 'launchtube') {
    return new RpcKasContractClient('launchtube');
  }
  return new RpcKasContractClient('rpc');
}

class RpcKasContractClient implements KasContractClient {
  constructor(private readonly transferMode: RpcTransferMode = 'rpc') {}

  async claim(input: ClaimParams): Promise<ClaimResult> {
    const controllerId = requireEnv('KAS_CONTROLLER_CONTRACT_ID');
    const rpcUrl = process.env.KAS_RPC_URL || 'https://soroban-testnet.stellar.org';
    const network = (process.env.KAS_NETWORK || 'testnet').toLowerCase();
    const networkPassphrase =
      process.env.KAS_NETWORK_PASSPHRASE ||
      (network === 'testnet'
        ? 'Test SDF Network ; September 2015'
        : Networks.PUBLIC);
    const secret = process.env.KAS_CALLER_SECRET;
    if (!secret) {
      // Fallback to mock if signer not available
      return new MockKasContractClient().claim(input);
    }

    const kp = Keypair.fromSecret(secret);
    const signer = basicNodeSigner(kp, networkPassphrase);
    const client = (await sc.Client.from({
      rpcUrl,
      networkPassphrase,
      contractId: controllerId,
      publicKey: kp.publicKey(),
      signTransaction: signer.signTransaction,
      signAuthEntry: signer.signAuthEntry,
    })) as any;

    const eventHex = input.eventId
      ? input.eventId.replace(/-/g, '').toLowerCase()
      : uuidToHex16(process.env.DEFAULT_EVENT_ID || '00000000-0000-0000-0000-000000000000');
    const eventBytes = Buffer.from(eventHex, 'hex');
    const tx = await client.claim({
      event_id: eventBytes,
      participant: input.recipientAddress,
      tx_type: 'staff',
    });

    let lastSimResult: rpc.Api.SimulateTransactionResponse | null = null;

    try {
      try {
        const sim = await tx.simulate();
        lastSimResult = sim;
        console.info(
          '[kas][rpc] simulation result',
          JSON.stringify({
            status: sim.status,
            latestLedger: sim.latestLedger,
            sequence: sim.transactionData?.transaction().sequence(),
          }),
        );
      } catch (simulationError) {
        throw toKasClaimError(simulationError, 'simulation_failed');
      }

      await tx.sign({ force: true });
      console.info('[kas][rpc] signed sequence', tx.signed?.sequence);

      let sent;
      try {
        sent = await tx.send();
      } catch (sendError) {
        throw toKasClaimError(sendError, 'transaction_submission_failed');
      }
      console.info('[kas][rpc] send response', JSON.stringify(sent.sendTransactionResponse));

      const finalResponse = sent.getTransactionResponse;
      console.info('[kas][rpc] final response', JSON.stringify(finalResponse));

      if (!finalResponse || finalResponse.status !== 'SUCCESS') {
        throw toKasClaimError(
          new Error(`transaction_failed(${JSON.stringify(finalResponse ?? sent.sendTransactionResponse)})`),
          'claim_failed',
        );
      }

      const amount = normalizeAmount(
        input.amount ?? (process.env.DEFAULT_KAS_FAUCET_AMOUNT ?? '30.0000000'),
      );

      return {
        txHash: sent.sendTransactionResponse?.hash ?? randomTxHash(),
        timestamp: nowSeconds(),
        amount,
      };
    } catch (error) {
      const claimError = toKasClaimError(error, lastSimResult ? 'claim_failed' : 'simulation_failed');
      if (lastSimResult?.events?.length) {
        claimError.meta.simulationEvents = lastSimResult.events.map((evt) => {
          const event = evt as any;
          return {
            topics: event?.topics,
            data: event?.data,
            contractId: event?.contractId,
            type: event?.type,
          };
        });
      }
      throw claimError;
    }
  }

  async transferFromWallet(input: {
    fromContractId: string;
    toAddress: string;
    amountKas: string;
    memo?: string | null;
    signedXdr?: string | null;
    signedPayload?: { func: string; auth: string[] } | null;
    signedInvocation?: Record<string, unknown> | null;
  }): Promise<ClaimResult> {
    const amountKas = normalizeAmount(input.amountKas);
    if (this.transferMode === 'launchtube') {
      return this.transferViaLaunchtube(input, amountKas);
    }
    return this.transferViaRpc(
      {
        fromContractId: input.fromContractId,
        toAddress: input.toAddress,
        amountKas,
        memo: input.memo ?? null,
        signedInvocation: input.signedInvocation ?? null,
      },
      amountKas,
    );
  }

  private async transferViaRpc(
    input: {
      fromContractId: string;
      toAddress: string;
      amountKas: string;
      memo?: string | null;
      signedInvocation?: Record<string, unknown> | null;
    },
    amountKas: string,
  ): Promise<ClaimResult> {
    if (!input.signedInvocation) {
      throw new KasTransferError('signed_invocation_required', 'Signed invocation payload is required for RPC mode');
    }

    const rpcUrl = process.env.KAS_RPC_URL || 'https://soroban-testnet.stellar.org';
    const allowHttp = rpcUrl.startsWith('http://');
    const server = new rpc.Server(rpcUrl, { allowHttp });

    const network = (process.env.KAS_NETWORK || 'testnet').toLowerCase();
    const networkPassphrase =
      process.env.KAS_NETWORK_PASSPHRASE ||
      (network === 'testnet'
        ? 'Test SDF Network ; September 2015'
        : Networks.PUBLIC);

    const sponsorSecret = requireEnv('KAS_CALLER_SECRET');
    const sponsorKeypair = Keypair.fromSecret(sponsorSecret);

    const tokenContractId = requireEnv('KAS_CONTRACT_ID');

    const signedInvocationPayload = input.signedInvocation as Record<string, unknown>;

    if (typeof signedInvocationPayload?.tx !== 'string' || signedInvocationPayload.tx.length === 0) {
      throw new KasTransferError('signed_invocation_invalid', 'Signed invocation missing transaction XDR');
    }

    const simulationResult = signedInvocationPayload?.simulationResult as
      | { auth?: unknown }
      | undefined;
    const simulationAuth = Array.isArray(simulationResult?.auth) ? simulationResult?.auth : null;
    if (!simulationAuth || simulationAuth.length === 0) {
      throw new KasTransferError('signed_invocation_invalid', 'Signed invocation missing authorization entries', {
        reason: 'simulationResult.auth_missing',
      });
    }

    const simulationTransactionDataBase64 = signedInvocationPayload?.simulationTransactionData;
    if (typeof simulationTransactionDataBase64 !== 'string' || simulationTransactionDataBase64.length === 0) {
      throw new KasTransferError('signed_invocation_invalid', 'Signed invocation missing simulationTransactionData', {
        reason: 'simulationTransactionData_missing',
      });
    }

    const amountMinimal = kasToMinimal(amountKas);
    const invocationDefinition = buildKasTransferInvocation({
      tokenContractId,
      fromContractId: input.fromContractId,
      toAddress: input.toAddress,
      amountMinimal,
    });

    let sorobanData: xdr.SorobanTransactionData;
    const authEntries: xdr.SorobanAuthorizationEntry[] = [];
    let hostFunction: xdr.HostFunction;

    try {
      sorobanData = xdr.SorobanTransactionData.fromXDR(simulationTransactionDataBase64, 'base64');
    } catch (error) {
      throw new KasTransferError('signed_invocation_invalid', 'simulationTransactionData is not valid XDR', {
        reason: 'simulationTransactionData_invalid',
        error: error instanceof Error ? error.message : error,
      });
    }

    try {
      hostFunction = xdr.HostFunction.fromXDR(invocationDefinition.funcXdr, 'base64');
    } catch (error) {
      throw new KasTransferError('sponsor_sign_failed', 'Failed to encode host function', {
        error: error instanceof Error ? error.message : error,
      });
    }

    for (let index = 0; index < simulationAuth.length; index++) {
      const entry = simulationAuth[index];
      if (typeof entry !== 'string' || entry.length === 0) {
        throw new KasTransferError('signed_invocation_invalid', 'Authorization entry is invalid', {
          reason: 'auth_entry_invalid',
          index,
        });
      }
      try {
        authEntries.push(xdr.SorobanAuthorizationEntry.fromXDR(entry, 'base64'));
      } catch (error) {
        throw new KasTransferError('signed_invocation_invalid', 'Authorization entry is not valid XDR', {
          reason: 'auth_entry_invalid_xdr',
          index,
          error: error instanceof Error ? error.message : error,
        });
      }
    }

    const authExpirationLedgers: number[] = [];
    for (const entry of authEntries) {
      const credentials = entry.credentials();
      if (credentials.switch().name === 'sorobanCredentialsAddress') {
        try {
          const credentialValue = credentials.value() as xdr.SorobanAddressCredentials | undefined;
          const expiration = credentialValue
            ? Number(credentialValue.signatureExpirationLedger())
            : NaN;
          if (Number.isFinite(expiration)) {
            authExpirationLedgers.push(expiration);
          }
        } catch (error) {
          kasDebugLog('transfer:auth-expiration-read-failed', {
            error: error instanceof Error ? error.message : error,
          });
        }
      }
    }
    const minAuthExpirationLedger = authExpirationLedgers.length
      ? Math.min(...authExpirationLedgers)
      : null;

    const invokeHostFunctionOp = new xdr.InvokeHostFunctionOp({
      hostFunction,
      auth: authEntries,
    });

    const operation = new xdr.Operation({
      sourceAccount: null,
      body: xdr.OperationBody.invokeHostFunction(invokeHostFunctionOp),
    });

    let sponsorSequence = '0';
    try {
      const sponsorAccountInfo = await server.getAccount(sponsorKeypair.publicKey());
      if (sponsorAccountInfo && typeof sponsorAccountInfo.sequenceNumber === 'function') {
        sponsorSequence = sponsorAccountInfo.sequenceNumber();
      }
    } catch (error) {
      kasDebugLog('transfer:get-account-fallback', { error: error instanceof Error ? error.message : error });
    }

    const sponsorAccount = new Account(sponsorKeypair.publicKey(), sponsorSequence);
    const baseFee = process.env.KAS_RPC_BASE_FEE && /^[0-9]+$/.test(process.env.KAS_RPC_BASE_FEE)
      ? process.env.KAS_RPC_BASE_FEE
      : '1000';

    const builder = new TransactionBuilder(sponsorAccount, {
      fee: baseFee,
      networkPassphrase,
    });

    builder.setTimeout(0);
    builder.setSorobanData(sorobanData);
    builder.addOperation(operation as any);

    if (input.memo) {
      try {
        builder.addMemo(Memo.text(input.memo));
      } catch (error) {
        throw new KasTransferError('signed_invocation_invalid', 'Memo is invalid for Soroban transaction', {
          reason: 'memo_invalid',
          error: error instanceof Error ? error.message : error,
        });
      }
    }

    const rebuiltTx = builder.build();

    let preparedTx;
    try {
      preparedTx = await server.prepareTransaction(rebuiltTx);
    } catch (error) {
      throw new KasTransferError('sponsor_sign_failed', 'Failed to prepare Soroban transaction', {
        error: error instanceof Error ? error.message : error,
      });
    }

    const getSequence = (tx: any): string | null => {
      if (!tx) return null;
      if (typeof tx.sequence === 'string') return tx.sequence;
      if (tx.innerTransaction && typeof tx.innerTransaction.sequence === 'string') {
        return tx.innerTransaction.sequence;
      }
      return null;
    };

    const originalSeq = getSequence(rebuiltTx as any);
    const preparedSeq = getSequence(preparedTx as any);

    if ((preparedTx as any).feeSource && (preparedTx as any).feeSource !== sponsorKeypair.publicKey()) {
      kasDebugLog('transfer:override-fee-source', {
        previous: (preparedTx as any).feeSource,
        next: sponsorKeypair.publicKey(),
      });
      (preparedTx as any).feeSource = sponsorKeypair.publicKey();
    }

    kasDebugLog('transfer:prepared-transaction', {
      originalSeq,
      preparedSeq,
      sponsorSequence,
      txType: Object.getPrototypeOf(rebuiltTx).constructor.name,
      feeSource: (preparedTx as any).feeSource,
    });

    try {
      preparedTx.sign(sponsorKeypair);
    } catch (error) {
      throw new KasTransferError('sponsor_sign_failed', 'Failed to sign Soroban transaction with sponsor', {
        error: error instanceof Error ? error.message : error,
      });
    }

    const preparedEnvelopeXdr = preparedTx.toEnvelope().toXDR('base64');

    const pollIntervalMs = sanitizePositiveInt(process.env.KAS_RPC_POLL_INTERVAL_MS, DEFAULT_RPC_POLL_INTERVAL_MS);
    const timeoutMs = sanitizePositiveInt(process.env.KAS_RPC_TIMEOUT_MS, DEFAULT_RPC_TIMEOUT_MS);

    kasDebugLog('transfer:submit-options', {
      pollIntervalMs,
      timeoutMs,
    });

    let submission;
    try {
      submission = await submitSignedXdrViaRpc(server, preparedEnvelopeXdr, {
        pollIntervalMs,
        timeoutMs,
      });
    } catch (error) {
      if (error instanceof KasTransferError && error.code === 'submission_failed') {
        const rawDetails = (error.details as Record<string, unknown>) ?? {};
        const sendTransaction = rawDetails.sendTransaction as SerializedSendResponse | undefined;
        const errorResultXdr = sendTransaction?.errorResultXdr;
        if (errorResultXdr) {
          let txResultCode: string | null = null;
          try {
            const txResult = xdr.TransactionResult.fromXDR(errorResultXdr, 'base64');
            txResultCode = txResult.result().switch().name;
          } catch (decodeError) {
            kasDebugLog('transfer:result-decode-failed', {
              error: decodeError instanceof Error ? decodeError.message : decodeError,
            });
          }

          if (txResultCode === 'txSorobanInvalid') {
            const latestLedger = typeof sendTransaction?.latestLedger === 'number'
              ? sendTransaction?.latestLedger
              : null;
            const reason =
              minAuthExpirationLedger !== null && latestLedger !== null && latestLedger >= minAuthExpirationLedger
                ? 'credentials_expired'
                : 'soroban_invalid';
            const mappedCode = reason === 'credentials_expired' ? 'signed_invocation_expired' : 'signed_invocation_invalid';
            throw new KasTransferError(mappedCode, reason === 'credentials_expired'
              ? 'Soroban authorization expired; obtain a fresh passkey signature'
              : 'Soroban authorization invalid for this invocation', {
              reason,
              expirationLedger: minAuthExpirationLedger ?? undefined,
              latestLedger: latestLedger ?? undefined,
              raw: rawDetails,
            });
          }
        }
      }
      throw error;
    }

    console.info(
      '[kas][rpc] submit transfer',
      JSON.stringify({ hash: submission.txHash, ledger: submission.ledger ?? null }),
    );

    return {
      txHash: submission.txHash,
      timestamp: nowSeconds(),
      amount: amountKas,
      ledger: submission.ledger,
      mode: 'rpc',
      rawResponse: submission.raw,
    };
  }

  private async transferViaLaunchtube(
    input: {
      fromContractId: string;
      toAddress: string;
      amountKas: string;
      memo?: string | null;
      signedXdr?: string | null;
      signedPayload?: { func: string; auth: string[] } | null;
      signedInvocation?: Record<string, unknown> | null;
    },
    amountKas: string,
  ): Promise<ClaimResult> {
    const launchtube = getLaunchtubeConfig();
    if (!launchtube) {
      throw new KasTransferError('launchtube_unavailable', 'Launchtube configuration is missing');
    }

    const tokenContractId = requireEnv('KAS_CONTRACT_ID');
    const amountMinimal = kasToMinimal(amountKas);

    const usingSignedXdr = Boolean(input.signedXdr);
    const invocationPayload = usingSignedXdr
      ? null
      : input.signedPayload ?? buildKasTransferInvocation({
          tokenContractId,
          fromContractId: input.fromContractId,
          toAddress: input.toAddress,
          amountMinimal,
        });

    const endpoint = launchtube.url;

    const performRequest = async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), launchtube.timeoutMs);
      let requestDescriptor: Record<string, unknown> = {};
      try {
        const params = new URLSearchParams();

        if (usingSignedXdr && input.signedXdr) {
          params.set('xdr', input.signedXdr);
          requestDescriptor = { mode: 'xdr' };
        } else if (invocationPayload) {
          const normalizedPayload = 'funcXdr' in invocationPayload
            ? invocationPayload
            : { funcXdr: invocationPayload.func, authXdr: invocationPayload.auth };

          params.set('func', normalizedPayload.funcXdr);
          normalizedPayload.authXdr.forEach((authEntry: string) => {
            params.append('auth', authEntry);
          });
          requestDescriptor = {
            mode: 'func',
            authCount: normalizedPayload.authXdr.length,
          };

          const network = (process.env.KAS_NETWORK || 'testnet').toLowerCase();
          const networkPassphrase =
            process.env.KAS_NETWORK_PASSPHRASE ||
            (network === 'public' ? Networks.PUBLIC : 'Test SDF Network ; September 2015');
          params.set('networkPassphrase', networkPassphrase);
        }

        if (input.memo) {
          params.set('memo', input.memo);
          requestDescriptor = { ...requestDescriptor, memo: true };
        }

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${launchtube.jwt}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
          signal: controller.signal,
        });

        let responseBody: any = null;
        try {
          responseBody = await response.json();
        } catch (error) {
          throw new KasTransferError('launchtube_unavailable', 'Invalid response from Launchtube (JSON parse failed)', {
            status: response.status,
            request: requestDescriptor,
          });
        }

        const status = responseBody?.status ?? (responseBody?.ok === true ? 'success' : responseBody?.status);
        const errorCode = responseBody?.error?.code ?? null;
        const errorMessage = responseBody?.error?.message ?? responseBody?.message;

        if (!response.ok || status !== 'success' || responseBody?.error) {
          const code = errorCode ?? (response.ok ? 'submission_failed' : 'launchtube_unavailable');
          const message = errorMessage ?? `Launchtube responded with status ${response.status}`;
          throw new KasTransferError(code, message, {
            status: response.status,
            response: responseBody,
            request: requestDescriptor,
          });
        }

        const txHash: string | undefined = responseBody?.txHash ?? responseBody?.result?.txHash ?? responseBody?.hash;
        if (!txHash || typeof txHash !== 'string') {
          throw new KasTransferError('submission_failed', 'Launchtube response missing txHash', {
            response: responseBody,
            request: requestDescriptor,
          });
        }

        const ledger: number | null = typeof responseBody?.ledger === 'number'
          ? responseBody.ledger
          : typeof responseBody?.result?.ledger === 'number'
            ? responseBody.result.ledger
            : null;

        return { payload: responseBody, txHash, ledger };
      } catch (error) {
        if (error instanceof KasTransferError) {
          throw error;
        }
        if ((error as Error)?.name === 'AbortError') {
          throw new KasTransferError('launchtube_timeout', 'Launchtube request timed out', {
            request: requestDescriptor,
          });
        }
        throw new KasTransferError('launchtube_unavailable', `Failed to reach Launchtube: ${(error as Error)?.message ?? error}`, {
          request: requestDescriptor,
        });
      } finally {
        clearTimeout(timeout);
      }
    };

    let lastError: unknown;
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const { payload, txHash, ledger } = await performRequest();
        return {
          txHash,
          timestamp: nowSeconds(),
          amount: amountKas,
          ledger,
          mode: 'launchtube',
          rawResponse: payload,
        };
      } catch (error) {
        lastError = error;
        if (error instanceof KasTransferError) {
          const status = typeof (error.details as any)?.status === 'number' ? (error.details as any).status : 0;
          const retryable = attempt < maxAttempts &&
            (error.code === 'launchtube_unavailable' || error.code === 'launchtube_timeout') &&
            status >= 500;
          if (retryable) {
            console.warn(`[kas][rpc] Launchtube attempt ${attempt} failed (${error.code}); retrying...`);
            continue;
          }
        }
        throw error;
      }
    }

    if (lastError instanceof Error) throw lastError;
    throw new KasTransferError('launchtube_unavailable', 'Launchtube request failed unexpectedly');
  }

  async setFaucetConfig(input: { eventId: string; amountMinimal: string | number | bigint; cooldownSecs: number; enabled: boolean; caller: string }) {
    const controllerId = requireEnv('KAS_CONTROLLER_CONTRACT_ID');
    const rpcUrl = process.env.KAS_RPC_URL || 'https://soroban-testnet.stellar.org';
    const network = (process.env.KAS_NETWORK || 'testnet').toLowerCase();
    const networkPassphrase = process.env.KAS_NETWORK_PASSPHRASE || (network === 'testnet' ? 'Test SDF Network ; September 2015' : Networks.PUBLIC);
    const secret = process.env.KAS_CALLER_SECRET;
    if (!secret) return { timestamp: nowSeconds() };
    const kp = Keypair.fromSecret(secret);
    const signer = basicNodeSigner(kp, networkPassphrase);
    const client = (await sc.Client.from({
      rpcUrl,
      networkPassphrase,
      contractId: controllerId,
      publicKey: kp.publicKey(),
      signTransaction: signer.signTransaction,
      signAuthEntry: signer.signAuthEntry,
    })) as any;
    const eventHex = input.eventId.replace(/-/g, '').toLowerCase();
    const bytes = Buffer.from(eventHex, 'hex');
    const amt = BigInt(input.amountMinimal as any);
    const tx = await client.set_faucet_config({
      caller: input.caller,
      event_id: bytes,
      amount: amt,
      cooldown_secs: input.cooldownSecs,
      enabled: input.enabled,
    });
    await tx.signAndSend();
    return { timestamp: nowSeconds() };
  }

  async removeFaucetConfig(input: { eventId: string; caller: string }) {
    const controllerId = requireEnv('KAS_CONTROLLER_CONTRACT_ID');
    const rpcUrl = process.env.KAS_RPC_URL || 'https://soroban-testnet.stellar.org';
    const network = (process.env.KAS_NETWORK || 'testnet').toLowerCase();
    const networkPassphrase = process.env.KAS_NETWORK_PASSPHRASE || (network === 'testnet' ? 'Test SDF Network ; September 2015' : Networks.PUBLIC);
    const secret = process.env.KAS_CALLER_SECRET;
    if (!secret) return { timestamp: nowSeconds() };
    const kp = Keypair.fromSecret(secret);
    const signer = basicNodeSigner(kp, networkPassphrase);
    const client = (await sc.Client.from({
      rpcUrl,
      networkPassphrase,
      contractId: controllerId,
      publicKey: kp.publicKey(),
      signTransaction: signer.signTransaction,
      signAuthEntry: signer.signAuthEntry,
    })) as any;
    const eventHex = input.eventId.replace(/-/g, '').toLowerCase();
    const bytes = Buffer.from(eventHex, 'hex');
    const tx = await client.remove_faucet_config({ caller: input.caller, event_id: bytes });
    await tx.signAndSend();
    return { timestamp: nowSeconds() };
  }
}

class CliKasContractClient implements KasContractClient {
  async claim(input: ClaimParams): Promise<ClaimResult> {
    const controllerId = requireEnv('KAS_CONTROLLER_CONTRACT_ID');
    const network = process.env.KAS_NETWORK || 'testnet';
    const rpcUrl = process.env.KAS_RPC_URL || 'https://soroban-testnet.stellar.org';
    const networkPassphrase =
      process.env.KAS_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015';
    const source = requireEnv('KAS_CALLER_ADDRESS');
    const secret = requireEnv('KAS_CALLER_SECRET');
    const eventHex = input.eventId ? input.eventId.replace(/-/g, '').toLowerCase() : uuidToHex16(process.env.DEFAULT_EVENT_ID || '00000000-0000-0000-0000-000000000000');

    const args = [
      'stellar', 'contract', 'invoke',
      '--id', controllerId,
      '--network', network,
      '--rpc-url', rpcUrl,
      '--network-passphrase', networkPassphrase,
      '--source-account', source,
      '--sign-with-key', secret,
      '--', 'claim',
      '--event_id', eventHex,
      '--participant', input.recipientAddress,
      '--tx_type', 'staff',
    ];
    const out = spawnSync(args[0], args.slice(1), { encoding: 'utf8' });
    if (out.status !== 0) {
      throw new Error(out.stderr || out.stdout || 'stellar CLI failed');
    }
    const combined = (out.stdout + '\n' + out.stderr).trim();
    const m = combined.match(/[0-9a-fA-F]{64}/);
    const txHash = m ? m[0] : randomTxHash();
    return {
      txHash,
      timestamp: nowSeconds(),
      amount: normalizeAmount(input.amount ?? (process.env.DEFAULT_KAS_FAUCET_AMOUNT ?? '30.0000000')),
    };
  }

  async transferFromWallet(input: { fromContractId: string; toAddress: string; amountKas: string; memo?: string | null; signedXdr?: string | null; signedPayload?: { func: string; auth: string[] } | null }): Promise<ClaimResult> {
    // SAC transfer にはウォレット署名が必要。CLI 経由の委譲署名は未対応のためモックへフォールバック。
    console.warn('[kas][cli] transferFromWallet not implemented; falling back to mock');
    return new MockKasContractClient().transferFromWallet(input);
  }

  async setFaucetConfig(input: { eventId: string; amountMinimal: string | number | bigint; cooldownSecs: number; enabled: boolean; caller: string }) {
    const controllerId = requireEnv('KAS_CONTROLLER_CONTRACT_ID');
    const network = process.env.KAS_NETWORK || 'testnet';
    const rpcUrl = process.env.KAS_RPC_URL || 'https://soroban-testnet.stellar.org';
    const networkPassphrase = process.env.KAS_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015';
    const source = requireEnv('KAS_CALLER_ADDRESS');
    const secret = requireEnv('KAS_CALLER_SECRET');
    const eventHex = input.eventId.replace(/-/g, '').toLowerCase();
    const args = [
      'stellar','contract','invoke',
      '--id', controllerId,
      '--network', network,
      '--rpc-url', rpcUrl,
      '--network-passphrase', networkPassphrase,
      '--source-account', source,
      '--sign-with-key', secret,
      '--', 'set_faucet_config',
      '--caller', input.caller,
      '--event_id', eventHex,
      '--amount', String(input.amountMinimal),
      '--cooldown_secs', String(input.cooldownSecs),
      '--enabled', input.enabled ? 'true' : 'false'
    ];
    const out = spawnSync(args[0], args.slice(1), { encoding: 'utf8' });
    if (out.status !== 0) throw new Error(out.stderr || out.stdout || 'stellar CLI failed');
    const combined = (out.stdout + '\n' + out.stderr).trim();
    const m = combined.match(/[0-9a-fA-F]{64}/);
    return { timestamp: nowSeconds(), txHash: m ? m[0] : undefined };
  }

  async removeFaucetConfig(input: { eventId: string; caller: string }) {
    const controllerId = requireEnv('KAS_CONTROLLER_CONTRACT_ID');
    const network = process.env.KAS_NETWORK || 'testnet';
    const rpcUrl = process.env.KAS_RPC_URL || 'https://soroban-testnet.stellar.org';
    const networkPassphrase = process.env.KAS_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015';
    const source = requireEnv('KAS_CALLER_ADDRESS');
    const secret = requireEnv('KAS_CALLER_SECRET');
    const eventHex = input.eventId.replace(/-/g, '').toLowerCase();
    const args = [
      'stellar','contract','invoke',
      '--id', controllerId,
      '--network', network,
      '--rpc-url', rpcUrl,
      '--network-passphrase', networkPassphrase,
      '--source-account', source,
      '--sign-with-key', secret,
      '--', 'remove_faucet_config',
      '--caller', input.caller,
      '--event_id', eventHex
    ];
    const out = spawnSync(args[0], args.slice(1), { encoding: 'utf8' });
    if (out.status !== 0) throw new Error(out.stderr || out.stdout || 'stellar CLI failed');
    const combined = (out.stdout + '\n' + out.stderr).trim();
    const m = combined.match(/[0-9a-fA-F]{64}/);
    return { timestamp: nowSeconds(), txHash: m ? m[0] : undefined };
  }
}

function resolveKasClientMode(): 'rpc' | 'launchtube' | 'cli' | 'mock' {
  return getResolvedSubmissionMode();
}

function sanitizePositiveInt(value: number | string | undefined, fallback: number): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  if (typeof parsed === 'number' && Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  return fallback;
}

function serializeSendTransactionResponse(response: rpc.Api.SendTransactionResponse): SerializedSendResponse {
  return {
    status: response.status,
    hash: response.hash,
    latestLedger: response.latestLedger,
    latestLedgerCloseTime: response.latestLedgerCloseTime,
    ...(response.errorResult ? { errorResultXdr: response.errorResult.toXDR('base64') } : {}),
    ...(response.diagnosticEvents?.length
      ? { diagnosticEventsXdr: response.diagnosticEvents.map((event) => event.toXDR('base64')) }
      : {}),
  };
}

function serializeGetTransactionResponse(
  response: rpc.Api.GetTransactionResponse,
): SerializedGetTransactionResponse {
  const base: SerializedGetTransactionResponse = {
    status: response.status,
    txHash: response.txHash,
    latestLedger: response.latestLedger,
    latestLedgerCloseTime: response.latestLedgerCloseTime,
    oldestLedger: response.oldestLedger,
    oldestLedgerCloseTime: response.oldestLedgerCloseTime,
  };

  if ('ledger' in response && typeof response.ledger === 'number') {
    base.ledger = response.ledger;
  }
  if ('createdAt' in response && typeof response.createdAt === 'number') {
    base.createdAt = response.createdAt;
  }
  if ('applicationOrder' in response && typeof response.applicationOrder === 'number') {
    base.applicationOrder = response.applicationOrder;
  }
  if ('feeBump' in response) {
    base.feeBump = response.feeBump;
  }
  if ('resultXdr' in response && response.resultXdr) {
    base.resultXdr = response.resultXdr.toXDR('base64');
  }
  if ('envelopeXdr' in response && response.envelopeXdr) {
    base.envelopeXdr = response.envelopeXdr.toXDR('base64');
  }
  if ('resultMetaXdr' in response && response.resultMetaXdr) {
    base.resultMetaXdr = response.resultMetaXdr.toXDR('base64');
  }
  if ('diagnosticEventsXdr' in response && response.diagnosticEventsXdr?.length) {
    base.diagnosticEventsXdr = response.diagnosticEventsXdr.map((event) => event.toXDR('base64'));
  }
  if ('returnValue' in response && response.returnValue) {
    base.returnValue = response.returnValue.toXDR('base64');
  }

  return base;
}

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      message: error.message,
      name: error.name,
    };
  }
  return { message: String(error ?? 'unknown') };
}

async function delay(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function requireEnv(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`Missing env: ${key}`);
  return v;
}

export function getKasClientMode(): 'rpc' | 'launchtube' | 'cli' | 'mock' {
  return resolveKasClientMode();
}

function kasToMinimal(amountKas: string): string {
  const bn = new BigNumber(amountKas);
  if (!bn.isFinite() || bn.lt(0)) {
    throw new KasTransferError('invalid_amount', `Invalid amountKas: ${amountKas}`);
  }
  return bn.multipliedBy(1e7).decimalPlaces(0, BigNumber.ROUND_HALF_UP).toFixed(0);
}

function buildKasTransferInvocation(input: {
  tokenContractId: string;
  fromContractId: string;
  toAddress: string;
  amountMinimal: string;
}) {
  const contract = new SorobanContract(input.tokenContractId);
  const from = SorobanAddress.fromString(input.fromContractId);
  const to = SorobanAddress.fromString(input.toAddress);
  const amountVal = nativeToScVal(input.amountMinimal, { type: 'i128' });

  const operation = contract.call('transfer', from.toScVal(), to.toScVal(), amountVal);
  const invokeOp = operation.body().value() as xdr.InvokeHostFunctionOp;
  const hostFunction = invokeOp.hostFunction();
  const authEntries = invokeOp
    .auth()
    .map((entry: xdr.SorobanAuthorizationEntry) => entry.toXDR('base64'));

  return {
    funcXdr: hostFunction.toXDR('base64'),
    authXdr: authEntries,
  };
}
