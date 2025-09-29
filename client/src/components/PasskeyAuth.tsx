import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Fingerprint, Shield, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import hippoMascot from "@assets/generated_images/Hippo_mascot_character_f90271b7.png";
import {
  authenticateExisting,
  registerAndAuthenticate,
  type ParticipantRecord,
} from "@/lib/passkeyKit";
import { useAuth } from "@/contexts/AuthContext";

interface PasskeyAuthProps {
  onAuthComplete: (participantData: {
    id: string;
    walletAddress: string;
    walletContractId?: string;
    displayName?: string;
    email?: string | null;
    questProgress: any;
    credentialId?: string;
    authToken?: string | null;
  }) => void;
  isLoading?: boolean;
}

type AuthStep = "start" | "authenticating" | "complete";

type StoredState = {
  credentialId: string | null;
  userId: string | null;
};

function readStoredState(): StoredState {
  if (typeof window === "undefined") {
    return { credentialId: null, userId: null };
  }
  return {
    credentialId: window.localStorage.getItem("passkeyCredentialId"),
    userId: window.localStorage.getItem("passkeyUserId"),
  };
}

export default function PasskeyAuth({
  onAuthComplete,
  isLoading = false,
}: PasskeyAuthProps) {
  const { t } = useTranslation();
  const { setAuthenticating, login } = useAuth();

  const [authStep, setAuthStep] = useState<AuthStep>("start");
  const [error, setError] = useState("");
  const [completedParticipant, setCompletedParticipant] =
    useState<ParticipantRecord | null>(null);
  const [credentialId, setCredentialId] = useState<string | null>(null);
  const [walletContractId, setWalletContractId] = useState<string | null>(null);
  const [storedCredentialId, setStoredCredentialId] = useState<string | null>(
    null
  );
  const [storedUserId, setStoredUserId] = useState<string | null>(null);

  useEffect(() => {
    const stored = readStoredState();
    setStoredCredentialId(stored.credentialId);
    setStoredUserId(stored.userId);
  }, []);

  const hasStoredCredential = useMemo(
    () => Boolean(storedCredentialId || storedUserId),
    [storedCredentialId, storedUserId]
  );
  const isAuthenticatingStep = authStep === "authenticating";

  const persistPasskeyState = (
    credential: string,
    participant: ParticipantRecord
  ) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("passkeyCredentialId", credential);
    if (participant.userId) {
      window.localStorage.setItem("passkeyUserId", participant.userId);
    }
    setStoredCredentialId(credential);
    setStoredUserId(participant.userId ?? null);
  };

  const clearStoredPasskeyState = () => {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem("passkeyCredentialId");
    window.localStorage.removeItem("passkeyUserId");
    setStoredCredentialId(null);
    setStoredUserId(null);
  };

  const finalizeAuth = (
    participant: ParticipantRecord,
    credential: string,
    walletId?: string | null,
    authToken?: string | null
  ) => {
    const walletContract = walletId ?? participant.walletContractId ?? null;
    const walletAddress =
      participant.walletAddress ??
      walletContract ??
      `MOCK_WALLET_${participant.id.slice(0, 8).toUpperCase()}`;
    const displayName =
      participant.displayName ||
      `User_${participant.id.slice(0, 6).toUpperCase()}`;
    const email = participant.email ?? null;

    setWalletContractId(walletContract);
    setCompletedParticipant({ ...participant, walletAddress, displayName });
    setCredentialId(credential);
    setAuthStep("complete");

    persistPasskeyState(credential, participant);

    const questProgress = participant.questProgress ?? {};

    login({
      id: participant.id,
      walletAddress,
      walletContractId: walletContract ?? undefined,
      displayName,
      credentialId: credential,
      questProgress,
    }, authToken ?? undefined);

    onAuthComplete({
      id: participant.id,
      walletAddress,
      walletContractId: walletContract ?? undefined,
      displayName,
      email,
      questProgress,
      credentialId: credential,
      authToken: authToken ?? undefined,
    });
  };

  const handlePasskeyAuth = async () => {
    setAuthStep("authenticating");
    setError("");
    setAuthenticating(true);

    try {
      const result = await registerAndAuthenticate();
      finalizeAuth(
        result.participant,
        result.credentialId,
        result.walletContractId,
        result.authToken ?? null
      );
    } catch (error) {
      console.error("Authentication failed:", error);
      const fallbackMessage = t("common.errors.transactionFailed", {
        defaultValue: "Authentication failed",
      });
      setError(error instanceof Error ? error.message : fallbackMessage);
      setCredentialId(null);
      setCompletedParticipant(null);
      setWalletContractId(null);
      setAuthStep("start");
    } finally {
      setAuthenticating(false);
    }
  };

  const handleResumeAuth = async () => {
    setAuthStep("authenticating");
    setError("");
    setAuthenticating(true);

    try {
      const result = await authenticateExisting({
        credentialId: storedCredentialId ?? undefined,
        storedUserId,
      });
      finalizeAuth(
        result.participant,
        result.credentialId,
        result.walletContractId,
        result.authToken ?? null
      );
    } catch (error) {
      console.error("Authentication resume failed:", error);
      const fallbackMessage = t("common.errors.transactionFailed", {
        defaultValue: "Authentication failed",
      });
      setError(error instanceof Error ? error.message : fallbackMessage);
      setAuthStep("start");
    } finally {
      setAuthenticating(false);
    }
  };

  return (
    <Card className="w-full max-w-lg mx-auto">
      <CardHeader className="text-center pb-4">
        <div className="w-24 h-24 mx-auto mb-4">
          <img
            src={hippoMascot}
            alt="KabaDAO Hippo Mascot"
            className="w-full h-full object-contain"
          />
        </div>
        <CardTitle className="text-2xl font-bold">
          Welcome to KabaDAO Quest!
        </CardTitle>
        <CardDescription>
          指紋認証または顔認証だけで安全なウォレットを作成
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {authStep === "start" && (
          <>
            {error && (
              <p
                className="text-sm text-destructive text-center"
                data-testid="text-error"
              >
                {error}
              </p>
            )}

            <Button
              onClick={
                hasStoredCredential ? handleResumeAuth : handlePasskeyAuth
              }
              disabled={isLoading || isAuthenticatingStep}
              className="w-full text-lg py-6"
              data-testid="button-passkey-auth"
            >
              <Fingerprint className="w-5 h-5 mr-2" />
              {hasStoredCredential
                ? t("passkey.resume", { defaultValue: "既存のパスキーで続行" })
                : t("passkey.createWallet")}
            </Button>

            {hasStoredCredential && (
              <Button
                variant="outline"
                onClick={() => {
                  clearStoredPasskeyState();
                  handlePasskeyAuth();
                }}
                disabled={isLoading || isAuthenticatingStep}
                className="w-full text-sm"
                data-testid="button-passkey-register"
              >
                {t("passkey.recreate", { defaultValue: "パスキーを作り直す" })}
              </Button>
            )}
          </>
        )}

        {authStep === "authenticating" && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-primary/20 flex items-center justify-center animate-pulse">
              <Fingerprint className="w-8 h-8 text-primary" />
            </div>
            <h3 className="text-lg font-semibold">
              {t("passkey.authenticating")}
            </h3>
            <p className="text-muted-foreground">
              {t("passkey.biometricPrompt")}
            </p>
          </div>
        )}

        {authStep === "complete" && (
          <div className="text-center space-y-6">
            <div className="w-16 h-16 mx-auto rounded-full bg-accent/20 flex items-center justify-center">
              <Shield className="w-8 h-8 text-accent" />
            </div>
            <h3 className="text-lg font-semibold text-accent">
              {t("passkey.walletCreated")}
            </h3>
            <p className="text-muted-foreground">{t("passkey.walletReady")}</p>
            {completedParticipant?.walletAddress && (
              <div className="text-sm text-left space-y-1 bg-muted/30 rounded-md p-3">
                <p className="font-semibold text-muted-foreground">
                  {t("qr.walletAddress")}
                </p>
                <p className="font-mono break-words text-foreground">
                  {completedParticipant.walletAddress}
                </p>
              </div>
            )}
            {walletContractId && (
              <div className="text-xs text-left space-y-1 bg-muted/20 rounded-md p-3">
                <p className="font-semibold text-muted-foreground">
                  {t("passkey.smartWalletId", {
                    defaultValue: "Smart Wallet Contract",
                  })}
                </p>
                <p className="font-mono break-words text-foreground">
                  {walletContractId}
                </p>
              </div>
            )}
            {credentialId && (
              <p className="text-xs text-muted-foreground break-words">
                Passkey ID: {credentialId}
              </p>
            )}

            <Button
              onClick={() => {
                if (completedParticipant) {
                  const walletAddress =
                    completedParticipant.walletAddress ||
                    `MOCK_WALLET_${completedParticipant.id
                      .slice(0, 8)
                      .toUpperCase()}`;

                  onAuthComplete({
                    id: completedParticipant.id,
                    walletAddress,
                    walletContractId: walletContractId ?? undefined,
                    questProgress: completedParticipant.questProgress ?? {},
                  });
                }
              }}
              className="w-full text-lg py-6"
              data-testid="button-next-quest"
            >
              {t("common.nextQuest")}
            </Button>
          </div>
        )}

        <div className="text-xs text-muted-foreground text-center space-y-1">
          <p>{t("passkey.securityNote")}</p>
          <p>{t("passkey.noPasswords")}</p>
        </div>
      </CardContent>
    </Card>
  );
}
