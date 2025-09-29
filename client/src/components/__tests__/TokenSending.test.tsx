import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TokenSending from "../TokenSending";
import * as api from "@/lib/tokenReturnApi";
import i18n from "@/i18n";
import { I18nextProvider } from "react-i18next";

function renderComponent(container: HTMLDivElement, ui: React.ReactNode) {
  let root: Root | null = null;
  act(() => {
    root = createRoot(container);
    root.render(ui);
  });
  return root!;
}

describe("TokenSending component", () => {
  let container: HTMLDivElement;
  let root: Root;
  let queryClient: QueryClient;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
  });

  afterEach(() => {
    queryClient.clear();
    if (root) {
      act(() => root.unmount());
    }
    container.remove();
    vi.restoreAllMocks();
  });

  it("renders balance and history returned from API", async () => {
    vi.spyOn(api, "fetchBalance").mockResolvedValue({
      walletAddress: "GUSERWALLET",
      minimumAmountKas: "1.0000000",
      adminAddress: "GADMIN",
      balanceKas: "5.5000000",
      lastReturn: {
        id: "r1",
        amountKas: "2.0000000",
        status: "confirmed",
        txHash: "hash1",
        createdAt: new Date("2024-01-01T00:00:00Z").toISOString(),
      },
    });
    vi.spyOn(api, "fetchHistory").mockResolvedValue({
      logs: [
        {
          id: "h1",
          amountKas: "1.5000000",
          status: "confirmed",
          txHash: "hash2",
          createdAt: new Date("2024-01-02T00:00:00Z").toISOString(),
        },
      ],
    });

    root = renderComponent(
      container,
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <TokenSending participantId="p1" walletAddress="GUSERWALLET" onTransactionComplete={() => {}} />
        </QueryClientProvider>
      </I18nextProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.textContent).toContain("あなたの残高");
    expect(container.textContent).toContain("5.5000000 KAS");
    expect(container.textContent).toContain("最近の返却履歴");
    expect(container.textContent).toContain("1.5000000 KAS");
  });

  it("shows validation message when amount exceeds balance", async () => {
    vi.spyOn(api, "fetchBalance").mockResolvedValue({
      walletAddress: "GUSERWALLET",
      minimumAmountKas: "1.0000000",
      adminAddress: "GADMIN",
      balanceKas: "2.0000000",
      lastReturn: null,
    });
    vi.spyOn(api, "fetchHistory").mockResolvedValue({ logs: [] });

    root = renderComponent(
      container,
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <TokenSending participantId="p1" walletAddress="GUSERWALLET" onTransactionComplete={() => {}} />
        </QueryClientProvider>
      </I18nextProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const input = container.querySelector<HTMLInputElement>("input[data-testid='token-return-amount-input']");
    expect(input).toBeTruthy();

    await act(async () => {
      input!.value = "3";
      input!.dispatchEvent(new Event("input", { bubbles: true }));
      await Promise.resolve();
    });

    expect(container.textContent).toContain("残高を超える金額は返却できません。");
  });
});
