import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Zap, Trophy, Loader2, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import nftBadge from "@assets/scaj2025.png";
import {
  fetchHasClaimed,
  fetchProof,
  mintSbt,
  type ProofResponse,
  SbtApiError,
} from "@/lib/sbtClient";

interface NFTMintingProps {
  walletAddress: string;
  walletContractId?: string | null;
  participantId: string;
  email: string;
  onMintComplete: (tokenId: string) => void;
  isLoading?: boolean;
  eventId?: string;
  metadataCid?: string;
  metadataSha256?: string;
  contractId?: string;
}

type MintStatus = "checking" | "ready" | "minting" | "complete";

export default function NFTMinting({
  walletAddress,
  walletContractId,
  participantId,
  email,
  onMintComplete,
  isLoading = false,
  eventId: eventIdProp,
  metadataCid: metadataCidProp,
  metadataSha256: metadataSha256Prop,
  contractId: contractIdProp,
}: NFTMintingProps) {
  const { t } = useTranslation();

  const [mintStatus, setMintStatus] = useState<MintStatus>("checking");
  const [tokenId, setTokenId] = useState<string>("");
  const [mintedAtIso, setMintedAtIso] = useState<string | null>(null);
  const [proof, setProof] = useState<ProofResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isClaimCheckRunning, setIsClaimCheckRunning] =
    useState<boolean>(false);
  const [hasMintHistory, setHasMintHistory] = useState<boolean>(false);
  const [contractId, setContractId] = useState<string | null>(
    contractIdProp ?? import.meta.env.VITE_POAP_SBT_CONTRACT_ID ?? null
  );

  const eventId = useMemo(
    () =>
      eventIdProp ??
      import.meta.env.VITE_DEFAULT_EVENT_ID ??
      import.meta.env.VITE_PUBLIC_DEFAULT_EVENT_ID ??
      "",
    [eventIdProp]
  );

  const metadataCid = useMemo(
    () => metadataCidProp ?? import.meta.env.VITE_POAP_METADATA_CID ?? "",
    [metadataCidProp]
  );

  const metadataSha256 = useMemo(
    () => metadataSha256Prop ?? import.meta.env.VITE_POAP_METADATA_SHA256 ?? "",
    [metadataSha256Prop]
  );

  const metadataUnavailable = !metadataCid || !metadataSha256;
  const participantUnavailable = !participantId;

  const displayedMetadataCid = useMemo(() => {
    if (proof?.metadataCid && proof.metadataCid !== "mock-cid") {
      return proof.metadataCid;
    }
    if (metadataCid) {
      return metadataCid;
    }
    return proof?.metadataCid ?? "";
  }, [proof, metadataCid]);

  const stellarExpertUrl = useMemo(() => {
    if (!contractId) return null;
    const network = import.meta.env.VITE_STELLAR_EXPERT_NETWORK ?? "testnet";
    return `https://stellar.expert/explorer/${network}/contract/${contractId}`;
  }, [contractId]);

  const resolveSbtErrorMessage = useCallback(
    (error: SbtApiError) => {
      switch (error.message) {
        case "participant_missing_wallet":
          return t("errors.sbtParticipantMissingWallet", {
            defaultValue:
              "ウォレット情報が見つかりません。再度パスキーでログインしてウォレットを生成してください。",
          });
        case "token_already_minted":
          return t("errors.sbtAlreadyMinted", {
            defaultValue: "このイベントのSBTは既にミント済みです。",
          });
        case "sbt_contract_unconfigured":
          return t("errors.sbtContractUnconfigured", {
            defaultValue:
              "SBTコントラクトが未設定です。運営に問い合わせてください。",
          });
        case "event_id_required":
          return t("errors.sbtEventMissing", {
            defaultValue: "イベントIDの解決に失敗しました。",
          });
        default:
          return error.message;
      }
    },
    [t]
  );

  const formattedMintedAt = useMemo(() => {
    if (!mintedAtIso) return null;
    try {
      return new Date(mintedAtIso).toLocaleString();
    } catch (error) {
      return mintedAtIso;
    }
  }, [mintedAtIso]);

  const refreshProof = useCallback(async () => {
    if (!eventId || !walletAddress) return;
    try {
      const proofResponse = await fetchProof({ eventId, owner: walletAddress });
      setProof(proofResponse);
      setMintedAtIso(new Date(proofResponse.issuedAt * 1000).toISOString());
    } catch (error) {
      console.warn("[SBT] Failed to fetch proof", error);
    }
  }, [eventId, walletAddress]);

  useEffect(() => {
    let cancelled = false;
    if (!eventId || !walletAddress) {
      setMintStatus("ready");
      setProof(null);
      return;
    }

    const run = async () => {
      setIsClaimCheckRunning(true);
      setErrorMessage(null);
      setMintStatus("checking");

      try {
        const response = await fetchHasClaimed({ eventId, walletAddress });
        if (cancelled) return;

        if (response.claimed && response.tokenId) {
          setHasMintHistory(true);
          setTokenId(response.tokenId);
          setMintedAtIso(response.mintedAt ?? null);
          if (!contractId && import.meta.env.VITE_POAP_SBT_CONTRACT_ID) {
            setContractId(import.meta.env.VITE_POAP_SBT_CONTRACT_ID);
          }
          setMintStatus("complete");
          await refreshProof();
        } else {
          if (response.tokenId) {
            setHasMintHistory(true);
            setTokenId(response.tokenId);
            setMintedAtIso(response.mintedAt ?? null);
            if (!contractId && import.meta.env.VITE_POAP_SBT_CONTRACT_ID) {
              setContractId(import.meta.env.VITE_POAP_SBT_CONTRACT_ID);
            }
          } else {
            setHasMintHistory(false);
            setTokenId("");
            setMintedAtIso(null);
            setProof(null);
          }
          setMintStatus("ready");
        }
      } catch (error) {
        if (cancelled) return;
        console.error("[SBT] has-claimed failed", error);
        const message =
          error instanceof SbtApiError
            ? error.message
            : t("errors.unexpected", "予期しないエラーが発生しました");
        setErrorMessage(message);
        setMintStatus("ready");
      } finally {
        if (!cancelled) {
          setIsClaimCheckRunning(false);
        }
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, [eventId, walletAddress, refreshProof, t]);

  const handleMint = async () => {
    if (participantUnavailable) {
      setErrorMessage("参加者情報が取得できませんでした");
      return;
    }

    if (!eventId) {
      setErrorMessage("DEFAULT_EVENT_ID が設定されていません");
      return;
    }

    if (metadataUnavailable) {
      setErrorMessage(
        "metadata CID / SHA-256 が未設定です (.env の VITE_POAP_METADATA_* を確認してください)"
      );
      return;
    }

    setMintStatus("minting");
    setErrorMessage(null);

    try {
      const result = await mintSbt({
        participantId,
        walletAddress,
        eventId,
        metadataCid,
        metadataSha256,
      });

      setHasMintHistory(true);
      setTokenId(result.tokenId);
      if (result.contractId) {
        setContractId(result.contractId);
      }
      setMintedAtIso(result.mintedAt ?? new Date().toISOString());
      setProof({
        tokenId: result.tokenId,
        metadataCid: result.metadataCid,
        issuedAt: result.mintedAt
          ? Math.floor(new Date(result.mintedAt).getTime() / 1000)
          : Math.floor(Date.now() / 1000),
        revoked: false,
      });
      setMintStatus("complete");

      refreshProof();
    } catch (error) {
      console.error("[SBT] mint failed", error);
    if (
      error instanceof SbtApiError &&
      error.message === "token_already_minted"
    ) {
      const existingTokenId =
        typeof error.details === "object" && error.details !== null
          ? (error.details as { tokenId?: string }).tokenId
          : undefined;
      if (existingTokenId) {
        setTokenId(existingTokenId);
      }
      if (!contractId && import.meta.env.VITE_POAP_SBT_CONTRACT_ID) {
        setContractId(import.meta.env.VITE_POAP_SBT_CONTRACT_ID);
      }
      setHasMintHistory(true);
      setMintStatus("complete");
      setErrorMessage(null);
      void refreshProof();
      return;
      }
      const message =
        error instanceof SbtApiError
          ? resolveSbtErrorMessage(error)
          : t("errors.unexpected", "予期しないエラーが発生しました");
      setErrorMessage(message);
      setMintStatus("ready");
    }
  };

  const shortenAddress = (address: string) => {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const mintDisabled =
    isLoading ||
    isClaimCheckRunning ||
    mintStatus !== "ready" ||
    metadataUnavailable ||
    participantUnavailable;

  return (
    <Card className="w-full max-w-lg mx-auto">
      <CardHeader className="text-center">
        <div className="w-24 h-24 mx-auto mb-4">
          <img
            src={nftBadge}
            alt="NFT Badge"
            className="w-full h-full object-contain"
          />
        </div>
        <CardTitle className="text-2xl font-bold">来場記念NFT</CardTitle>
        <CardDescription>
          Create proof of your participation in the KabaDAO blockchain adventure
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {errorMessage && (
          <Alert variant="destructive">
            <AlertTitle>エラー</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        {mintStatus === "checking" && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-muted flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <h3 className="text-lg font-semibold">既存の SBT を確認中...</h3>
            <p className="text-muted-foreground">
              しばらくお待ちください。ウォレットの保有状態を確認しています。
            </p>
          </div>
        )}

        {mintStatus === "ready" && (
          <>
            <div className="space-y-4">
              <div className="bg-card border border-card-border rounded-lg p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Email:</span>
                  <Badge variant="outline" data-testid="text-email">
                    {email}
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">
                    Network:
                  </span>
                  <Badge variant="outline">Stellar testnet</Badge>
                </div>
                {walletContractId && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">
                      Contract Wallet:
                    </span>
                    <Badge variant="outline">
                      {shortenAddress(walletContractId)}
                    </Badge>
                  </div>
                )}
                {eventId && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">
                      Event ID:
                    </span>
                    <Badge variant="outline">
                      {eventId.slice(0, 8)}…{eventId.slice(-4)}
                    </Badge>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="font-semibold">NFT Features:</h4>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>• ユニークな参加証明書</li>
                  <li>• 永続的なブロックチェーン記録</li>
                  <li>• SBT（ソウルバウンド）（譲渡不可）</li>
                </ul>
              </div>

              {(metadataUnavailable || participantUnavailable) && (
                <Alert>
                  <AlertTitle>セットアップが必要です</AlertTitle>
                  <AlertDescription className="space-y-1">
                    {participantUnavailable && (
                      <p>参加者情報を再取得してください。</p>
                    )}
                    {metadataUnavailable && (
                      <p>
                        metadata CID / SHA-256
                        が未設定です。`VITE_POAP_METADATA_CID` と
                        `VITE_POAP_METADATA_SHA256` を設定してください。
                      </p>
                    )}
                  </AlertDescription>
                </Alert>
              )}
            </div>

            {hasMintHistory && tokenId ? (
              <Button
                onClick={() => onMintComplete(tokenId)}
                className="w-full text-lg py-6"
                data-testid="button-next-quest"
              >
                {t("common.nextQuest")}
              </Button>
            ) : (
              <Button
                onClick={handleMint}
                disabled={mintDisabled}
                className="w-full text-lg py-6"
                data-testid="button-mint-nft"
              >
                <Zap className="w-5 h-5 mr-2" />
                NFTを取得
              </Button>
            )}
          </>
        )}

        {mintStatus === "minting" && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-primary/20 flex items-center justify-center animate-pulse">
              <Zap className="w-8 h-8 text-primary animate-bounce" />
            </div>
            <h3 className="text-lg font-semibold">Minting in Progress...</h3>
            <p className="text-muted-foreground">
              Creating your unique NFT on the blockchain
            </p>
            <div className="w-full bg-muted rounded-full h-2">
              <div
                className="bg-primary h-2 rounded-full animate-pulse"
                style={{ width: "75%" }}
              ></div>
            </div>
          </div>
        )}

        {mintStatus === "complete" && (
          <div className="text-center space-y-6">
            <div className="w-16 h-16 mx-auto rounded-full bg-accent/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-accent" />
            </div>
            <h3 className="text-lg font-semibold text-accent">
              NFT Minted Successfully!
            </h3>
            <div className="bg-accent/10 border border-accent/20 rounded-lg p-4">
              <p className="text-sm text-muted-foreground mb-2">Token ID</p>
              <p
                className="font-mono text-xs font-bold"
                data-testid="text-token-id"
              >
                {tokenId}
              </p>
            </div>
            {formattedMintedAt && (
              <p className="text-sm text-muted-foreground">
                Minted at {formattedMintedAt}
              </p>
            )}
            {proof && (
              <div className="space-y-2 text-sm text-muted-foreground">
                <div className="flex items-center justify-center space-x-2">
                  <Check className="w-4 h-4 text-accent" />
                  <span>On-chain proof ready</span>
                </div>
                <div className="font-mono break-all text-xs">
                  CID: {displayedMetadataCid || "N/A"}
                </div>
                {stellarExpertUrl && (
                  <a
                    href={stellarExpertUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline"
                  >
                    View on StellarExpert
                  </a>
                )}
              </div>
            )}
            <p className="text-muted-foreground">
              あなたのクエスト参加記録が保存されました！
            </p>

            <Button
              onClick={() => onMintComplete(tokenId)}
              className="w-full text-lg py-6"
              data-testid="button-next-quest"
            >
              {t("common.nextQuest")}
            </Button>
          </div>
        )}

        <div className="text-xs text-muted-foreground text-center space-y-1">
          <p>Gas fees covered by KabaDAO</p>
          <p>NFT will appear in your wallet shortly</p>
        </div>
      </CardContent>
    </Card>
  );
}
