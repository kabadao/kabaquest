import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { createKasContractClient, KasTransferError } from "../services/kasContract";
import { resetTokenReturnConfigCache } from "../config/tokenReturn";

type FetchCall = {
  input: unknown;
  init?: RequestInit;
};

describe("KasContractClient.transferFromWallet (Launchtube)", () => {
  const originalFetch = globalThis.fetch;
  const envBackup: Record<string, string | undefined> = {};
  let calls: FetchCall[] = [];

  beforeEach(() => {
    calls = [];
    envBackup.LAUNCHTUBE_URL = process.env.LAUNCHTUBE_URL;
    envBackup.LAUNCHTUBE_JWT = process.env.LAUNCHTUBE_JWT;
    envBackup.LAUNCHTUBE_TIMEOUT_MS = process.env.LAUNCHTUBE_TIMEOUT_MS;
    envBackup.KAS_CONTRACT_ID = process.env.KAS_CONTRACT_ID;
    envBackup.KAS_CONTROLLER_CONTRACT_ID = process.env.KAS_CONTROLLER_CONTRACT_ID;
    envBackup.KAS_RPC_MODE = process.env.KAS_RPC_MODE;

    process.env.LAUNCHTUBE_URL = "https://relay.test";
    process.env.LAUNCHTUBE_JWT = "test-token";
    process.env.LAUNCHTUBE_TIMEOUT_MS = "5000";
    process.env.KAS_CONTRACT_ID = "CC6XDVZGLTJTCWVIFM5OJHDKJLE3XAELSBXFDWMMD77UAAF6KOFSPCYT";
    process.env.KAS_CONTROLLER_CONTRACT_ID = "CCXCFFCGLORY7WYEUUKFDUN7DTA23CR4VPJVYAFM7NAV23324U43SBGL";
    delete process.env.KAS_RPC_MODE;
    resetTokenReturnConfigCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(envBackup)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    resetTokenReturnConfigCache();
  });

  function setFetchImplementation(impl: (input: unknown, init?: RequestInit) => Promise<Response>) {
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return impl(input, init);
    }) as typeof fetch;
  }

  it("returns tx hash and metadata on success", async () => {
    setFetchImplementation(async (_input, _init) => {
      return new Response(
        JSON.stringify({ status: "success", txHash: "abc123", ledger: 777, rpcHash: "relayhash" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = createKasContractClient();
    const fromContractId = "CB6UISNRFHMI3ELPWUH3OGKHGSAOTEWP62CLBZQK6LYVOVZ7I5DC3TRV";
    const toAddress = "GD6D4JS3H3MKO3SXZXLWJKFWKWXD3WE7JUZ7WXY6INF75RRZKHMCEIA5";

    const result = await client.transferFromWallet({
      fromContractId,
      toAddress,
      amountKas: "5.0000000",
      signedXdr: "AAAA",
    });

    expect(result.txHash).toBe("abc123");
    expect(result.amount).toBe("5.0000000");
    expect(result.mode).toBe("launchtube");
    expect(result.ledger).toBe(777);
    expect(result.rawResponse && typeof result.rawResponse).toBe("object");
    expect(calls).toHaveLength(1);
    expect(calls[0].input).toBe("https://relay.test");

    const body = String(calls[0].init?.body ?? "");
    const headers = calls[0].init?.headers as Record<string, string> | undefined;
    expect(headers?.["Content-Type"]).toBe("application/x-www-form-urlencoded");
    const params = new URLSearchParams(body);
    expect(params.get("xdr")).toBe("AAAA");
  });

  it("retries once and throws launchtube_unavailable on persistent 5xx", async () => {
    let attempt = 0;
    setFetchImplementation(async () => {
      attempt += 1;
      return new Response(JSON.stringify({ status: "error", message: "down" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    });

    const client = createKasContractClient();

    let captured: unknown;
    try {
      await client.transferFromWallet({
        fromContractId: "CB6UISNRFHMI3ELPWUH3OGKHGSAOTEWP62CLBZQK6LYVOVZ7I5DC3TRV",
        toAddress: "GD6D4JS3H3MKO3SXZXLWJKFWKWXD3WE7JUZ7WXY6INF75RRZKHMCEIA5",
        amountKas: "5.0000000",
        signedXdr: "AAAA",
      });
    } catch (error) {
      captured = error;
    }

    expect(captured).toBeInstanceOf(KasTransferError);
    expect((captured as KasTransferError).code).toBe("launchtube_unavailable");
    expect(attempt).toBe(2);
    expect(calls).toHaveLength(2);
  });

  it("maps submission failure responses to submission_failed", async () => {
    setFetchImplementation(async () => {
      return new Response(
        JSON.stringify({ status: "error", error: { code: "submission_failed", message: "Soroban rejected" } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = createKasContractClient();

    let captured: unknown;
    try {
      await client.transferFromWallet({
        fromContractId: "CB6UISNRFHMI3ELPWUH3OGKHGSAOTEWP62CLBZQK6LYVOVZ7I5DC3TRV",
        toAddress: "GD6D4JS3H3MKO3SXZXLWJKFWKWXD3WE7JUZ7WXY6INF75RRZKHMCEIA5",
        amountKas: "5.0000000",
        signedXdr: "AAAA",
      });
    } catch (error) {
      captured = error;
    }

    expect(captured).toBeInstanceOf(KasTransferError);
    const kasError = captured as KasTransferError;
    expect(kasError.code).toBe("submission_failed");
    expect(kasError.message).toBe("Soroban rejected");
  });

  it("surfaces launchtube_timeout when request aborts", async () => {
    setFetchImplementation(async () => {
      const error = new Error("Aborted");
      error.name = "AbortError";
      throw error;
    });

    const client = createKasContractClient();

    let captured: unknown;
    try {
      await client.transferFromWallet({
        fromContractId: "CB6UISNRFHMI3ELPWUH3OGKHGSAOTEWP62CLBZQK6LYVOVZ7I5DC3TRV",
        toAddress: "GD6D4JS3H3MKO3SXZXLWJKFWKWXD3WE7JUZ7WXY6INF75RRZKHMCEIA5",
        amountKas: "5.0000000",
        signedXdr: "AAAA",
      });
    } catch (error) {
      captured = error;
    }

    expect(captured).toBeInstanceOf(KasTransferError);
    expect((captured as KasTransferError).code).toBe("launchtube_timeout");
  });
});
