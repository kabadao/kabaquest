import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Send, CheckCircle2, ExternalLink, Trophy } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  fetchBalance,
  fetchHistory,
  postTransfer,
} from "@/lib/tokenReturnApi";
import { buildSignedInvocation, isPasskeyWalletConfigured } from "@/lib/passkeyWallet";
import { useAuth } from "@/contexts/AuthContext";

interface TokenSendingProps {
  participantId?: string;
  walletAddress?: string;
  onTransactionComplete: (txHash: string | null) => void;
}

type TxStatus = "ready" | "submitting" | "complete";

const AMOUNT_PATTERN = /^[0-9]+(\.[0-9]{1,7})?$/;

function normalizeKasAmount(value: string): string | null {
  const trimmed = value.trim();
  if (!AMOUNT_PATTERN.test(trimmed)) return null;
  const [ints, frac = ""] = trimmed.split(".");
  const normalizedInts = ints.replace(/^0+(?=\d)/, "") || "0";
  const normalizedFrac = (frac + "0000000").slice(0, 7);
  return `${normalizedInts}.${normalizedFrac}`;
}

function formatKas(value?: string) {
  if (!value) return "0.0000000";
  const [ints, frac = ""] = value.split(".");
  const normalizedFrac = (frac + "0000000").slice(0, 7);
  const intNumber = Number(ints || 0);
  const intl = Number.isNaN(intNumber)
    ? ints
    : intNumber.toLocaleString(undefined, { maximumFractionDigits: 0 });
  return `${intl}.${normalizedFrac}`;
}

function parseApiError(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const message = error.message;
  const jsonStart = message.indexOf("{");
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(message.slice(jsonStart));
      if (typeof parsed?.error === "string") {
        return parsed.error;
      }
    } catch (jsonError) {
      console.warn("[token-return] failed to parse error payload", jsonError);
    }
  }
  if (message.startsWith("401")) return "auth_required";
  if (message.startsWith("404")) return "participant_not_found";
  if (message.startsWith("409")) return "wallet_not_ready";
  if (message.startsWith("400")) return "invalid_request";
  if (message.includes("launchtube_unavailable")) return "launchtube_unavailable";
  if (message.includes("launchtube_timeout")) return "launchtube_timeout";
  if (message.includes("signed_invocation_expired")) return "signed_invocation_expired";
  if (message.includes("signed_invocation_invalid")) return "signed_invocation_invalid";
  if (message.includes("submission_failed")) return "submission_failed";
  if (message.includes("signed_xdr_required")) return "signed_xdr_required";
  if (message.includes("invalid_amount_minimal")) return "invalid_amount";
  return "unknown";
}

export default function TokenSending({
  participantId,
  walletAddress,
  onTransactionComplete,
}: TokenSendingProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const [amountInput, setAmountInput] = useState("");
  const [memoInput, setMemoInput] = useState("");
  const [status, setStatus] = useState<TxStatus>("ready");
  const [txHash, setTxHash] = useState<string | null>(null);
  const [completedAmount, setCompletedAmount] = useState<string | null>(null);
  const [prizeEligible, setPrizeEligible] = useState(false);

  const effectiveParticipantId = participantId ?? user?.id ?? null;

  const balanceQueryKey = useMemo(
    () => ["token-return", "balance", effectiveParticipantId].filter(Boolean),
    [effectiveParticipantId],
  );
  const historyQueryKey = useMemo(
    () => ["token-return", "history", effectiveParticipantId].filter(Boolean),
    [effectiveParticipantId],
  );

  const passkeyConfigured = isPasskeyWalletConfigured();

  const balanceQuery = useQuery({
    queryKey: balanceQueryKey,
    queryFn: () => fetchBalance(effectiveParticipantId ?? undefined),
    enabled: Boolean(effectiveParticipantId),
    staleTime: 30_000,
  });

  const credentialId = user?.credentialId ?? null;
  const walletContractId = user?.walletContractId ?? null;
  const effectiveWalletAddress = walletAddress ?? user?.walletAddress ?? null;

  const historyQuery = useQuery({
    queryKey: historyQueryKey,
    queryFn: () => fetchHistory(effectiveParticipantId ?? undefined, 10),
    enabled: Boolean(effectiveParticipantId),
    staleTime: 10_000,
  });

  useEffect(() => {
    if (balanceQuery.data && !amountInput) {
      setAmountInput(balanceQuery.data.minimumAmountKas);
    }
  }, [balanceQuery.data, amountInput]);

  const transferMutation = useMutation({
    mutationFn: (input: { amountKas: string; memo?: string | null; signedInvocation: unknown }) => {
      if (!effectiveParticipantId) {
        throw new Error('participant_missing');
      }
      return postTransfer({
        participantId: effectiveParticipantId ?? undefined,
        amountKas: input.amountKas,
        memo: input.memo ?? null,
        signedInvocation: input.signedInvocation,
      });
    },
    onSuccess: (response) => {
      setStatus("complete");
      const tx = response.transaction;
      setTxHash(tx.transactionHash ?? null);
      setCompletedAmount(tx.amount ?? null);
      setPrizeEligible(Math.random() > 0.5);
      toast({
        title: t("tokenReturn.successTitle", {
          defaultValue: "Tokens returned successfully",
        }),
      });
      void queryClient.invalidateQueries({ queryKey: balanceQueryKey });
      void queryClient.invalidateQueries({ queryKey: historyQueryKey });
      onTransactionComplete(tx.transactionHash ?? null);
    },
    onError: (error) => {
      setStatus("ready");
      const code = parseApiError(error);
      toast({
        title: t("tokenReturn.errorTitle", {
          defaultValue: "Failed to submit transfer",
        }),
        description: t(`tokenReturn.errors.${code}`, {
          defaultValue: t("tokenReturn.errors.unknown", {
            defaultValue: "Please try again or contact support.",
          }),
        }),
        variant: "destructive",
      });
    },
  });

  const balanceData = balanceQuery.data;
  const historyData = historyQuery.data;

  const normalizedAmount = useMemo(
    () => normalizeKasAmount(amountInput ?? ""),
    [amountInput],
  );

  const numericBalance = balanceData ? Number(balanceData.balanceKas) : NaN;
  const numericMinimum = balanceData ? Number(balanceData.minimumAmountKas) : NaN;
  const numericAmount = normalizedAmount ? Number(normalizedAmount) : NaN;

  const insufficientBalance =
    balanceData && !Number.isNaN(numericAmount) && numericAmount > numericBalance;
  const belowMinimum =
    balanceData && !Number.isNaN(numericAmount) && numericAmount < numericMinimum;

  const balanceUnavailable = Boolean(balanceQuery.error);

  const canSubmit =
    status === "ready" &&
    Boolean(
      effectiveParticipantId &&
      balanceData &&
      normalizedAmount &&
      credentialId &&
      walletContractId,
    ) &&
    !insufficientBalance &&
    !belowMinimum &&
    !transferMutation.isPending &&
    passkeyConfigured;

  const showHistory = Boolean(historyData?.logs?.length);

  if (!effectiveParticipantId || !effectiveWalletAddress || !credentialId || !walletContractId) {
    return (
      <Card className="w-full max-w-lg mx-auto">
        <CardContent className="py-8">
          <Alert>
            <AlertTitle>
              {t("tokenReturn.requireSessionTitle", {
                defaultValue: "Passkey session required",
              })}
            </AlertTitle>
            <AlertDescription>
              {t("tokenReturn.requireSessionDescription", {
                defaultValue:
                  "Please complete the earlier quests to unlock token return.",
              })}
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  if (!passkeyConfigured) {
    return (
      <Card className="w-full max-w-lg mx-auto">
        <CardContent className="py-8 space-y-3">
          <Alert>
            <AlertTitle>{t("tokenReturn.passkeyConfigMissingTitle", { defaultValue: "Passkey wallet not configured" })}</AlertTitle>
            <AlertDescription>
              {t("tokenReturn.passkeyConfigMissingDescription", {
                defaultValue: "Set VITE_PASSKEY_WALLET_WASM_HASH (and related RPC settings) in your environment, then restart the app.",
              })}
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  if (status === "complete") {
    return (
      <Card className="w-full max-w-lg mx-auto">
        <CardContent className="pt-8 text-center space-y-6">
          <div className="w-16 h-16 mx-auto rounded-full bg-accent/20 flex items-center justify-center">
            {prizeEligible ? (
              <Trophy className="w-8 h-8 text-accent" />
            ) : (
              <CheckCircle2 className="w-8 h-8 text-accent" />
            )}
          </div>
          <div className="space-y-2">
            <h3 className="text-xl font-bold text-accent">
              {prizeEligible
                ? t("tokenReturn.prizeTitle", {
                    defaultValue: "Congratulations!",
                  })
                : t("tokenReturn.completeTitle", {
                    defaultValue: "Return complete!",
                  })}
            </h3>
            <p className="text-muted-foreground">
              {prizeEligible
                ? t("tokenReturn.prizeDescription", {
                    defaultValue: "You've unlocked a surprise reward.",
                  })
                : t("tokenReturn.completeDescription", {
                    defaultValue: "Your KAS tokens were returned successfully.",
                  })}
            </p>
          </div>

          <div className="bg-card border border-card-border rounded-lg p-4 space-y-2">
            {txHash && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  {t("tokenReturn.txHashLabel", { defaultValue: "Transaction hash" })}
                </span>
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-primary hover:underline flex items-center space-x-1"
                  data-testid="link-transaction"
                >
                  <span>{txHash.slice(0, 10)}…{txHash.slice(-8)}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
            {completedAmount && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  {t("tokenReturn.amountSentLabel", { defaultValue: "Amount" })}
                </span>
                <span className="font-semibold">
                  {formatKas(completedAmount)} KAS
                </span>
              </div>
            )}
          </div>

          <Button
            variant="secondary"
            onClick={() => {
              setStatus("ready");
              setTxHash(null);
              setCompletedAmount(null);
              setMemoInput("");
              setAmountInput(balanceData?.minimumAmountKas ?? "");
              setPrizeEligible(false);
              void queryClient.invalidateQueries({ queryKey: historyQueryKey });
            }}
          >
            {t("tokenReturn.sendAnother", { defaultValue: "Send again" })}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-lg mx-auto">
      <CardHeader className="text-center space-y-2">
        <CardTitle>
          {t("tokenReturn.title", { defaultValue: "Return your KAS tokens" })}
        </CardTitle>
        <CardDescription>
          {t("tokenReturn.subtitle", {
            defaultValue: "Review your balance and send tokens back to the organizers.",
          })}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {balanceUnavailable && (
          <Alert variant="destructive">
            <AlertTitle>
              {t("tokenReturn.balanceErrorTitle", {
                defaultValue: "Unable to load balance",
              })}
            </AlertTitle>
            <AlertDescription>
              {t("tokenReturn.balanceErrorDescription", {
                defaultValue: "Check your connection and try again.",
              })}
            </AlertDescription>
          </Alert>
        )}

        <div className="bg-card border border-card-border rounded-lg p-4 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">
              {t("tokenReturn.balanceLabel", { defaultValue: "Your balance" })}
            </span>
            {balanceQuery.isLoading ? (
              <Skeleton className="h-5 w-24" />
            ) : (
              <Badge variant="outline" className="font-mono">
                {formatKas(balanceData?.balanceKas)} KAS
              </Badge>
            )}
          </div>
          <div className="flex justify-between items-center">
            <span className="text-sm text-muted-foreground">
              {t("tokenReturn.minimumLabel", { defaultValue: "Minimum return" })}
            </span>
            {balanceQuery.isLoading ? (
              <Skeleton className="h-5 w-24" />
            ) : (
              <Badge variant="outline" className="font-mono">
                {formatKas(balanceData?.minimumAmountKas)} KAS
              </Badge>
            )}
          </div>
          <div className="flex justify-between items-start">
            <span className="text-sm text-muted-foreground">
              {t("tokenReturn.adminAddressLabel", { defaultValue: "Destination" })}
            </span>
            {balanceQuery.isLoading ? (
              <Skeleton className="h-5 w-40" />
            ) : (
              <Badge variant="secondary" className="font-mono text-xs break-all">
                {balanceData?.adminAddress}
              </Badge>
            )}
          </div>
          {balanceData?.lastReturn && (
            <div className="rounded-md bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
              <div className="flex justify-between">
                <span>
                  {t("tokenReturn.lastReturnLabel", { defaultValue: "Last return" })}
                </span>
                <span className="font-mono">
                  {formatKas(balanceData.lastReturn.amountKas)} KAS
                </span>
              </div>
              <div className="flex justify-between">
                <span>
                  {t(`tokenReturn.status.${balanceData.lastReturn.status}`, {
                    defaultValue: balanceData.lastReturn.status,
                  })}
                </span>
                <span>
                  {new Date(balanceData.lastReturn.createdAt).toLocaleString()}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">
              {t("tokenReturn.amountInputLabel", { defaultValue: "Amount to return" })}
            </label>
            <Input
              inputMode="decimal"
              pattern={AMOUNT_PATTERN.source}
              value={amountInput}
              onChange={(event) => setAmountInput(event.target.value)}
              placeholder={balanceData ? balanceData.minimumAmountKas : "1.0000000"}
              disabled={status !== "ready" || balanceQuery.isLoading}
              data-testid="token-return-amount-input"
            />
            <p className="text-xs text-muted-foreground">
              {t("tokenReturn.amountHelp", {
                defaultValue: "Enter up to 7 decimal places.",
              })}
            </p>
            {insufficientBalance && (
              <p className="text-xs text-destructive">
                {t("tokenReturn.errorInsufficientBalance", {
                  defaultValue: "Amount exceeds your available balance.",
                })}
              </p>
            )}
            {belowMinimum && (
              <p className="text-xs text-destructive">
                {t("tokenReturn.errorBelowMinimum", {
                  defaultValue: "Amount must be at least the minimum return.",
                })}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">
              {t("tokenReturn.memoLabel", { defaultValue: "Memo (optional)" })}
            </label>
            <Input
              value={memoInput}
              onChange={(event) => setMemoInput(event.target.value)}
              placeholder={t("tokenReturn.memoPlaceholder", {
                defaultValue: "Thanks for the quest!",
              })}
              disabled={status !== "ready"}
            />
          </div>

          <Button
            className="w-full"
            disabled={!canSubmit}
            onClick={async () => {
              const normalized = normalizeKasAmount(amountInput);
              if (!normalized) {
                toast({
                  title: t("tokenReturn.errorInvalidAmount", {
                    defaultValue: "Enter a valid amount",
                  }),
                  variant: "destructive",
                });
                return;
              }

              if (
                !balanceData?.tokenContractId ||
                !balanceData?.sponsorAddress ||
                !credentialId ||
                !walletContractId ||
                !effectiveParticipantId
              ) {
                toast({
                  title: t("tokenReturn.errorTitle", {
                    defaultValue: "Failed to submit transfer",
                  }),
                  description: t("tokenReturn.errors.signed_xdr_required", {
                    defaultValue: "Passkey signature is required. Please reauthenticate and try again.",
                  }),
                  variant: "destructive",
                });
                return;
              }

              const amountMinimal = normalized.replace('.', '');
              setStatus("submitting");
              try {
                const signedInvocation = await buildSignedInvocation({
                  credentialId,
                  walletContractId,
                  tokenContractId: balanceData.tokenContractId,
                  toAddress: balanceData.adminAddress,
                  amountMinimal,
                  sponsorAddress: balanceData.sponsorAddress,
                });

                transferMutation.mutate({
                  amountKas: normalized,
                  memo: memoInput ? memoInput.trim() : null,
                  signedInvocation,
                });
              } catch (error) {
                console.error('[token-return] sign failed', error);
                setStatus("ready");
                let description: string;
                if (error instanceof Error && error.message === 'passkey_wallet_not_configured') {
                  description = t("tokenReturn.passkeyConfigMissingDescription", {
                    defaultValue: "Passkey wallet environment variables are missing. Configure VITE_PASSKEY_WALLET_WASM_HASH and restart.",
                  });
                } else if (error instanceof Error && error.message === 'sponsor_address_missing') {
                  description = t("tokenReturn.sponsorAddressMissing", {
                    defaultValue: "Sponsor account is not configured. Please refresh and contact support if the issue persists.",
                  });
                } else {
                  description = error instanceof Error ? error.message : t("tokenReturn.errors.unknown", {
                    defaultValue: "Something went wrong. Please try again.",
                  });
                }
                toast({
                  title: t("tokenReturn.errorTitle", {
                    defaultValue: "Failed to submit transfer",
                  }),
                  description,
                  variant: "destructive",
                });
              }
            }}
            data-testid="button-send-tokens"
          >
            {transferMutation.isPending ? (
              t("tokenReturn.submittingLabel", { defaultValue: "Submitting…" })
            ) : (
              <span className="flex items-center justify-center">
                <Send className="w-4 h-4 mr-2" />
                {t("tokenReturn.sendButton", { defaultValue: "Send tokens" })}
              </span>
            )}
          </Button>
        </div>

        {status === "submitting" && (
          <div className="text-center space-y-3">
            <div className="w-16 h-16 mx-auto rounded-full bg-primary/10 flex items-center justify-center animate-pulse">
              <Send className="w-8 h-8 text-primary" />
            </div>
            <p className="text-muted-foreground">
              {t("tokenReturn.submittingDescription", {
                defaultValue: "Review the passkey prompt if requested.",
              })}
            </p>
          </div>
        )}

        <Separator />

        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">
            {t("tokenReturn.historyTitle", { defaultValue: "Recent returns" })}
          </h3>
          {historyQuery.isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          )}
          {!historyQuery.isLoading && !showHistory && (
            <p className="text-xs text-muted-foreground">
              {t("tokenReturn.historyEmpty", {
                defaultValue: "No return transactions yet.",
              })}
            </p>
          )}
          {showHistory && (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {historyData!.logs.map((log) => (
                <div
                  key={log.id}
                  className="border border-card-border rounded-md p-3 text-sm space-y-1"
                >
                  <div className="flex justify-between">
                    <span className="font-mono text-xs">
                      {formatKas(log.amountKas)} KAS
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span>
                      {t(`tokenReturn.status.${log.status}`, {
                        defaultValue: log.status,
                      })}
                    </span>
                    {log.txHash && (
                      <a
                        href={`https://stellar.expert/explorer/testnet/tx/${log.txHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline inline-flex items-center space-x-1"
                      >
                        <span>{log.txHash.slice(0, 8)}…{log.txHash.slice(-6)}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
