import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  claimKas,
  getKasLogs,
  getKasDebug,
  getReturnLogs,
  KasClaimApiError,
  type FaucetLog,
  type ReturnLog,
} from "@/lib/kasApi";

type ClaimUiError = {
  message: string;
  reason: string | null;
  meta: Record<string, any> | null;
};
import { getStoredUserId } from "@/lib/adminAuth";
import { RefreshCw } from "lucide-react";

function useQueryParam(name: string): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}

export default function AdminDistributePage() {
  const [, navigate] = useLocation();
  const wallet = useQueryParam("wallet");
  const { t } = useTranslation();
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">(
    "idle"
  );
  const [result, setResult] = useState<{
    txHash: string;
    amount: string;
  } | null>(null);
  const [error, setError] = useState<ClaimUiError | null>(null);
  const [faucetLogs, setFaucetLogs] = useState<FaucetLog[]>([]);
  const [returnLogs, setReturnLogs] = useState<ReturnLog[]>([]);
  const [faucetStatus, setFaucetStatus] = useState<
    "idle" | "loading" | "error"
  >("idle");
  const [returnStatus, setReturnStatus] = useState<
    "idle" | "loading" | "error"
  >("idle");
  const [faucetError, setFaucetError] = useState<string>("");
  const [returnError, setReturnError] = useState<string>("");
  const [debugInfo, setDebugInfo] = useState<{
    controllerId: string | null;
    defaultEventId: string | null;
    clientMode: string;
  } | null>(null);

  const staffUserId = useMemo(() => getStoredUserId(), []);

  const fetchFaucetLogs = useCallback(async () => {
    setFaucetStatus("loading");
    setFaucetError("");
    try {
      const latest = await getKasLogs(10);
      setFaucetLogs(latest);
      setFaucetStatus("idle");
    } catch (error) {
      setFaucetStatus("error");
      setFaucetError(error instanceof Error ? error.message : "不明なエラー");
    }
  }, []);

  const fetchReturnHistory = useCallback(async () => {
    setReturnStatus("loading");
    setReturnError("");
    try {
      const latest = await getReturnLogs(10);
      setReturnLogs(latest);
      setReturnStatus("idle");
    } catch (error) {
      setReturnStatus("error");
      setReturnError(error instanceof Error ? error.message : "不明なエラー");
    }
  }, []);

  const handleDistribute = async () => {
    if (!wallet) return;
    setStatus("sending");
    setError(null);
    try {
      const res = await claimKas({ walletAddress: wallet });
      setResult({ txHash: res.txHash, amount: res.amount });
      setStatus("done");
    } catch (e) {
      if (e instanceof KasClaimApiError) {
        setError({ message: e.message, reason: e.reason, meta: e.meta });
      } else {
        const fallbackMessage = e instanceof Error ? e.message : "claim_failed";
        setError({ message: fallbackMessage, reason: null, meta: null });
      }
      setStatus("error");
    }
  };

  useEffect(() => {
    void fetchFaucetLogs();
    void fetchReturnHistory();
    (async () => {
      try {
        const info = await getKasDebug();
        setDebugInfo(info);
      } catch (e) {
        // ignore debug info errors
      }
    })();
  }, [fetchFaucetLogs, fetchReturnHistory]);

  if (!wallet) {
    return (
      <Card className="max-w-lg mx-auto mt-10">
        <CardHeader>
          <CardTitle>
            {t("adminDistribute.noWalletTitle", {
              defaultValue: "配布先ウォレット未指定",
            })}
          </CardTitle>
          <CardDescription>
            {t("adminDistribute.noWalletDescription", {
              defaultValue: "スキャン画面からやり直してください",
            })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => navigate("/admin/scan")}>
            {t("adminDistribute.backToScan", {
              defaultValue: "スキャンに戻る",
            })}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="max-w-lg mx-auto mt-10">
      <CardHeader>
        <CardTitle>
          {t("adminDistribute.distributeTitle", {
            defaultValue: "30 KAS 配布",
          })}
        </CardTitle>
        <CardDescription>
          {t("adminDistribute.distributeDescription", {
            defaultValue: "スタッフ承認により参加者へ報酬を配布します",
          })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {t("adminDistribute.walletLabel", { defaultValue: "配布先" })}
          </span>
          <Badge variant="outline" className="font-mono">
            {wallet}
          </Badge>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {t("adminDistribute.staffLabel", { defaultValue: "スタッフID" })}
          </span>
          <Badge variant="outline" className="font-mono">
            {staffUserId ?? "未ログイン"}
          </Badge>
        </div>

        {error && (
          <div className="text-destructive text-sm space-y-1 border border-destructive/40 rounded-md p-3 bg-destructive/5">
            <p className="font-semibold">
              {t("adminDistribute.errorPrefix", { defaultValue: "エラー" })}:{" "}
              {error.reason
                ? t(`adminDistribute.errorReasons.${error.reason}`, {
                    defaultValue: error.message,
                    message: error.message,
                  })
                : error.message}
            </p>
            {error.reason === "cooldown_active" &&
              typeof error.meta?.retryAfterSeconds === "number" && (
                <p className="text-xs">
                  {t("adminDistribute.cooldownHint", {
                    defaultValue:
                      "クールダウンが解除されるまで {{seconds}} 秒待ってから再度お試しください。",
                    seconds: Math.max(
                      0,
                      Math.floor(error.meta.retryAfterSeconds)
                    ),
                  })}
                </p>
              )}
            {error.reason === "insufficient_allowance" && (
              <p className="text-xs">
                {t("adminDistribute.allowanceHint", {
                  defaultValue:
                    "トレジャリーの allowance が不足しています。管理者に補充を依頼してください。",
                })}
              </p>
            )}
            {error.reason === "not_configured" && (
              <p className="text-xs">
                {t("adminDistribute.notConfiguredHint", {
                  defaultValue:
                    "対象イベントの faucet 設定が無効化されています。設定を確認してください。",
                })}
              </p>
            )}
            {error.reason === "emergency_stop_event" && (
              <p className="text-xs">
                {t("adminDistribute.emergencyEventHint", {
                  defaultValue:
                    "このイベントには緊急停止が設定されています。解除後に再実行してください。",
                })}
              </p>
            )}
            {error.reason === "emergency_stop_global" && (
              <p className="text-xs">
                {t("adminDistribute.emergencyGlobalHint", {
                  defaultValue:
                    "全イベントが緊急停止中です。管理者に解除を依頼してください。",
                })}
              </p>
            )}
            {error.meta?.rawMessage && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">
                  {t("adminDistribute.errorDetails", {
                    defaultValue: "詳細ログ",
                  })}
                </summary>
                <pre className="mt-1 whitespace-pre-wrap break-all bg-muted/30 p-2 rounded">
                  {String(error.meta.rawMessage)}
                </pre>
              </details>
            )}
          </div>
        )}

        {status !== "done" ? (
          <Button
            className="w-full"
            onClick={handleDistribute}
            disabled={status === "sending" || !staffUserId}
          >
            {status === "sending"
              ? t("adminDistribute.distributing", { defaultValue: "送信中…" })
              : t("adminDistribute.distributeButton", {
                  defaultValue: "30 KAS を配布する",
                })}
          </Button>
        ) : (
          <div className="space-y-2">
            <p className="text-accent font-semibold">
              {t("adminDistribute.successMessage", {
                defaultValue: "配布に成功しました",
              })}
            </p>
            {result && (
              <div className="text-xs bg-muted/30 p-3 rounded-md">
                <div>
                  txHash:{" "}
                  <span className="font-mono break-all">{result.txHash}</span>
                </div>
                <div>amount: {result.amount} KAS</div>
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => navigate("/admin/scan")}>
                {t("adminDistribute.nextParticipant", {
                  defaultValue: "次の参加者",
                })}
              </Button>
              <Button onClick={() => navigate("/admin")}>
                {t("adminDistribute.goToAdminHome", {
                  defaultValue: "管理トップ",
                })}
              </Button>
            </div>
          </div>
        )}

        <Tabs defaultValue="faucet" className="mt-6">
          <TabsList className="grid grid-cols-2">
            <TabsTrigger value="faucet">
              {t("adminDistribute.tabs.faucet", { defaultValue: "配布ログ" })}
            </TabsTrigger>
            <TabsTrigger value="return">
              {t("adminDistribute.tabs.return", { defaultValue: "返却ログ" })}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="faucet" className="space-y-3 pt-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">
                {t("adminDistribute.headings.faucet", {
                  defaultValue: "最近の配布ログ",
                })}
              </h4>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void fetchFaucetLogs()}
                disabled={faucetStatus === "loading"}
              >
                <RefreshCw className="mr-1 h-3 w-3" />
                {t("adminDistribute.refresh", { defaultValue: "更新" })}
              </Button>
            </div>
            {faucetStatus === "error" && (
              <p className="text-xs text-destructive">
                {t("adminDistribute.fetchError", {
                  message: faucetError,
                  defaultValue: "取得に失敗しました: {{message}}",
                })}
              </p>
            )}
            <div className="space-y-1 text-xs">
              {faucetStatus === "loading" && (
                <p className="text-muted-foreground">
                  {t("adminDistribute.loading", {
                    defaultValue: "読み込み中…",
                  })}
                </p>
              )}
              {faucetStatus !== "loading" && faucetLogs.length === 0 && (
                <p className="text-muted-foreground">
                  {t("adminDistribute.emptyFaucet", {
                    defaultValue: "ログなし",
                  })}
                </p>
              )}
              {faucetLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex justify-between gap-2 border-b py-1"
                >
                  <span className="font-mono truncate" title={log.txHash}>
                    {log.txHash.slice(0, 12)}…
                  </span>
                  <span>{log.amount} KAS</span>
                  <span className="text-muted-foreground" title={log.createdAt}>
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="return" className="space-y-3 pt-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">
                {t("adminDistribute.headings.return", {
                  defaultValue: "最近の返却ログ",
                })}
              </h4>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void fetchReturnHistory()}
                disabled={returnStatus === "loading"}
              >
                <RefreshCw className="mr-1 h-3 w-3" />
                {t("adminDistribute.refresh", { defaultValue: "更新" })}
              </Button>
            </div>
            {returnStatus === "error" && (
              <p className="text-xs text-destructive">
                {t("adminDistribute.fetchError", {
                  message: returnError,
                  defaultValue: "取得に失敗しました: {{message}}",
                })}
              </p>
            )}
            {returnStatus === "loading" && (
              <p className="text-xs text-muted-foreground">
                {t("adminDistribute.loading", { defaultValue: "読み込み中…" })}
              </p>
            )}
            {returnStatus !== "loading" && returnLogs.length === 0 && (
              <p className="text-xs text-muted-foreground">
                {t("adminDistribute.emptyReturn", {
                  defaultValue: "返却履歴がありません",
                })}
              </p>
            )}
            {returnLogs.length > 0 && (
              <div className="space-y-2 text-xs">
                {returnLogs.map((log) => {
                  const metadata =
                    log.metadata && typeof log.metadata === "object"
                      ? (log.metadata as Record<string, unknown>)
                      : null;
                  const statusLabel = t(`tokenReturn.status.${log.status}`, {
                    defaultValue: log.status,
                  });
                  const statusVariant:
                    | "destructive"
                    | "outline"
                    | "secondary"
                    | "default" =
                    log.status === "failed"
                      ? "destructive"
                      : log.status === "pending"
                      ? "outline"
                      : "secondary";
                  const modeKey =
                    metadata && typeof metadata.mode === "string"
                      ? metadata.mode
                      : null;
                  const modeLabel = modeKey
                    ? t(`adminDistribute.modes.${modeKey}`, {
                        defaultValue: modeKey,
                      })
                    : null;
                  const ledger =
                    metadata && typeof metadata.ledger === "number"
                      ? metadata.ledger
                      : null;
                  const rpcHash =
                    metadata && typeof metadata.rpcHash === "string"
                      ? metadata.rpcHash
                      : null;
                  const errorCode =
                    metadata && typeof metadata.errorCode === "string"
                      ? metadata.errorCode
                      : null;
                  const rawResponse =
                    metadata && typeof metadata.rawResponse === "string"
                      ? metadata.rawResponse
                      : null;
                  return (
                    <div
                      key={log.id}
                      className="rounded-md border border-card-border p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm">
                          {log.amount} KAS
                        </span>
                        <Badge variant={statusVariant}>{statusLabel}</Badge>
                      </div>
                      <div className="flex items-center justify-between text-muted-foreground gap-2">
                        <span
                          className="font-mono truncate"
                          title={log.fromAddress}
                        >
                          {log.fromAddress.slice(0, 12)}…
                        </span>
                        <span>{new Date(log.createdAt).toLocaleString()}</span>
                      </div>
                      {log.txHash && (
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">
                            {t("adminDistribute.txLabel", {
                              defaultValue: "tx",
                            })}
                          </span>
                          <a
                            href={`https://stellar.expert/explorer/testnet/tx/${log.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-primary hover:underline"
                          >
                            {log.txHash.slice(0, 10)}…{log.txHash.slice(-8)}
                          </a>
                        </div>
                      )}
                      {modeLabel && (
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>
                            {t("adminDistribute.modeLabel", {
                              defaultValue: "mode",
                            })}
                          </span>
                          <Badge variant="outline">{modeLabel}</Badge>
                        </div>
                      )}
                      {ledger !== null && (
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>
                            {t("adminDistribute.ledgerLabel", {
                              defaultValue: "ledger",
                            })}
                          </span>
                          <span className="font-mono">{ledger}</span>
                        </div>
                      )}
                      {rpcHash && (
                        <div className="flex items-center justify-between text-muted-foreground gap-2">
                          <span>
                            {t("adminDistribute.rpcHashLabel", {
                              defaultValue: "RPC hash",
                            })}
                          </span>
                          <span className="font-mono truncate" title={rpcHash}>
                            {rpcHash.slice(0, 10)}…{rpcHash.slice(-8)}
                          </span>
                        </div>
                      )}
                      {errorCode && (
                        <div className="flex items-center justify-between text-destructive">
                          <span>
                            {t("adminDistribute.errorCodeLabel", {
                              defaultValue: "error",
                            })}
                          </span>
                          <span className="font-mono" title={errorCode}>
                            {errorCode}
                          </span>
                        </div>
                      )}
                      {rawResponse && (
                        <details className="text-muted-foreground">
                          <summary className="cursor-pointer">
                            {t("adminDistribute.rawResponseLabel", {
                              defaultValue: "詳細",
                            })}
                          </summary>
                          <pre className="mt-1 whitespace-pre-wrap break-all bg-muted/30 p-2 rounded">
                            {rawResponse}
                          </pre>
                        </details>
                      )}
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span>
                          {t("adminDistribute.participantLabel", {
                            defaultValue: "participant",
                          })}
                        </span>
                        <span
                          className="font-mono truncate"
                          title={log.eventParticipantId}
                        >
                          {log.eventParticipantId.slice(0, 8)}…
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>

        {debugInfo && (
          <div className="mt-6 space-y-1 text-xs text-muted-foreground">
            <div>
              KAS Controller:{" "}
              <span className="font-mono break-all">
                {debugInfo.controllerId ?? "unset"}
              </span>
            </div>
            <div>
              DEFAULT_EVENT_ID:{" "}
              <span className="font-mono break-all">
                {debugInfo.defaultEventId ?? "unset"}
              </span>
            </div>
            <div>
              KAS RPC Mode:{" "}
              <span className="font-mono">{debugInfo.clientMode}</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
