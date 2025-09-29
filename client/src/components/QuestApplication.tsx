import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import HeroSection from "./HeroSection";
import QuestProgress, { Quest } from "./QuestProgress";
import PasskeyAuth from "./PasskeyAuth";
import EmailCollection from "./EmailCollection";
import NFTMinting from "./NFTMinting";
import CoffeeTasting from "./CoffeeTasting";
import QRCodeGenerator from "./QRCodeGenerator";
import TokenSending from "./TokenSending";
import { ThemeToggle } from "./ThemeToggle";
import { LanguageToggle } from "./LanguageToggle";
import { LoginStatusHeader } from "./LoginStatusHeader";
import { useAuth } from "@/contexts/AuthContext";

type QuestStep =
  | "hero"
  | "auth"
  | "email"
  | "nft"
  | "coffee"
  | "qr"
  | "tokens"
  | "complete";

interface UserData {
  participantId?: string;
  walletAddress?: string;
  walletContractId?: string;
  email?: string;
  nftTokenId?: string;
  coffeeTokens?: number;
  transactionHash?: string;
}

export default function QuestApplication() {
  const { t } = useTranslation();
  const { login, isAuthenticated } = useAuth();
  const [currentStep, setCurrentStep] = useState<QuestStep>("hero");
  const [userData, setUserData] = useState<UserData>({});
  const explorerNetwork =
    (import.meta.env as any).VITE_STELLAR_NETWORK || "testnet";
  const [quests, setQuests] = useState<Quest[]>([
    {
      id: 1,
      title: t("quests.quest1.title"),
      description: t("quests.quest1.description"),
      status: "available",
    },
    {
      id: 2,
      title: t("quests.quest2.title"),
      description: t("quests.quest2.description"),
      status: "locked",
    },
    {
      id: 3,
      title: t("quests.quest3.title"),
      description: t("quests.quest3.description"),
      status: "locked",
    },
    {
      id: 4,
      title: t("quests.quest4.title"),
      description: t("quests.quest4.description"),
      status: "locked",
    },
    {
      id: 5,
      title: t("quests.quest5.title"),
      description: t("quests.quest5.description"),
      status: "locked",
    },
    {
      id: 6,
      title: t("quests.quest6.title"),
      description: t("quests.quest6.description"),
      status: "locked",
    },
  ]);

  useEffect(() => {
    if (!isAuthenticated) {
      setCurrentStep("hero");
    }
  }, [isAuthenticated]);

  const updateQuestStatus = (questId: number, status: Quest["status"]) => {
    setQuests((prev) =>
      prev.map((quest) => (quest.id === questId ? { ...quest, status } : quest))
    );
  };

  const unlockNextQuest = (questId: number) => {
    // Mark current quest as completed
    updateQuestStatus(questId, "completed");

    // Unlock next quest
    const nextQuest = quests.find((q) => q.id === questId + 1);
    if (nextQuest) {
      updateQuestStatus(questId + 1, "available");
    }
  };

  const handleStartQuest = () => {
    setCurrentStep("auth");
    updateQuestStatus(1, "in-progress");
  };

  const handleAuthComplete = (participantData: {
    id: string;
    walletAddress: string;
    walletContractId?: string;
    displayName?: string;
    email?: string | null;
    questProgress: any;
    credentialId?: string;
    authToken?: string | null;
  }) => {
    setUserData((prev) => ({
      ...prev,
      participantId: participantData.id,
      walletAddress: participantData.walletAddress,
      walletContractId: participantData.walletContractId,
      email:
        participantData.email &&
        !participantData.email.toLowerCase().endsWith("@temp.local")
          ? participantData.email
          : undefined,
    }));

    login(
      {
        id: participantData.id,
        walletAddress: participantData.walletAddress,
        walletContractId: participantData.walletContractId,
        displayName: participantData.displayName,
        questProgress: participantData.questProgress ?? {},
        credentialId: participantData.credentialId,
      },
      participantData.authToken ?? undefined
    );
    unlockNextQuest(1);
    setCurrentStep("email");
    updateQuestStatus(2, "in-progress");
  };

  const handleEmailSubmit = (email: string) => {
    setUserData((prev) => ({ ...prev, email }));
    unlockNextQuest(2);
    setCurrentStep("nft");
    updateQuestStatus(3, "in-progress");
  };

  const handleMintComplete = (tokenId: string) => {
    setUserData((prev) => ({ ...prev, nftTokenId: tokenId }));
    unlockNextQuest(3);
    setCurrentStep("coffee");
    updateQuestStatus(4, "in-progress");
  };

  const handleCoffeeTastingComplete = (rewardTokens: number) => {
    setUserData((prev) => ({ ...prev, coffeeTokens: rewardTokens }));
    unlockNextQuest(4);
    setCurrentStep("qr");
    updateQuestStatus(5, "in-progress");
  };

  const handleQRGenerated = () => {
    unlockNextQuest(5);
    setCurrentStep("tokens");
    updateQuestStatus(6, "in-progress");
  };

  const handleTransactionComplete = (txHash: string | null) => {
    setUserData((prev) => ({ ...prev, transactionHash: txHash ?? undefined }));
    unlockNextQuest(6);
    setCurrentStep("complete");
  };

  const handleQuestSelect = (questId: number) => {
    const quest = quests.find((q) => q.id === questId);
    if (quest?.status !== "available") return;

    // Navigate to the appropriate step based on quest ID
    const stepMap: Record<number, QuestStep> = {
      1: "auth",
      2: "email",
      3: "nft",
      4: "coffee",
      5: "qr",
      6: "tokens",
    };

    setCurrentStep(stepMap[questId]);
    updateQuestStatus(questId, "in-progress");
  };

  const handleBackToProgress = () => {
    setCurrentStep("hero");
  };

  const getCurrentQuestId = () => {
    const stepMap: Record<QuestStep, number> = {
      hero: 0,
      auth: 1,
      email: 2,
      nft: 3,
      coffee: 4,
      qr: 5,
      tokens: 6,
      complete: 6,
    };
    return stepMap[currentStep];
  };

  const questProgressLabel = (() => {
    const current = getCurrentQuestId() || 1;
    const total = 6;
    const raw = t("common.questProgress", { current, total });
    if (
      typeof raw === "string" &&
      (raw.includes("{current}") || raw.includes("{total}"))
    ) {
      return raw
        .replace("{current}", String(current))
        .replace("{total}", String(total));
    }
    return raw as string;
  })();

  if (currentStep === "hero") {
    return (
      <div className="min-h-screen bg-background">
        <LanguageToggle />
        <ThemeToggle />
        <LoginStatusHeader />
        <HeroSection onStartQuest={handleStartQuest} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <LanguageToggle />
      <ThemeToggle />
      <LoginStatusHeader />

      {/* Header with back button and progress */}
      <div className="sticky top-0 z-40 bg-background/80 backdrop-blur border-b border-border">
        <div className="container mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              onClick={handleBackToProgress}
              className="flex items-center space-x-2"
              data-testid="button-back"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t("common.back")}</span>
            </Button>

            <div className="text-sm text-muted-foreground">
              {questProgressLabel}
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-6 py-8">
        {/* Quest Progress */}
        <QuestProgress
          quests={quests}
          currentQuestId={getCurrentQuestId()}
          onQuestSelect={handleQuestSelect}
        />

        {/* Current Quest Step */}
        <div className="flex justify-center">
          {currentStep === "auth" && (
            <PasskeyAuth onAuthComplete={handleAuthComplete} />
          )}

          {currentStep === "email" && userData.participantId && (
            <EmailCollection
              participantId={userData.participantId}
              onEmailSubmit={handleEmailSubmit}
              initialEmail={userData.email}
            />
          )}

          {currentStep === "nft" &&
            userData.walletAddress &&
            userData.email &&
            userData.participantId && (
              <NFTMinting
                walletAddress={userData.walletAddress}
                walletContractId={userData.walletContractId}
                participantId={userData.participantId}
                email={userData.email}
                onMintComplete={handleMintComplete}
                eventId={import.meta.env.VITE_DEFAULT_EVENT_ID}
                metadataCid={import.meta.env.VITE_POAP_METADATA_CID}
                metadataSha256={import.meta.env.VITE_POAP_METADATA_SHA256}
                contractId={import.meta.env.VITE_POAP_SBT_CONTRACT_ID}
              />
            )}

          {currentStep === "coffee" && userData.walletAddress && (
            <CoffeeTasting
              walletAddress={userData.walletAddress}
              onTastingComplete={handleCoffeeTastingComplete}
            />
          )}

          {currentStep === "qr" && userData.walletAddress && (
            <QRCodeGenerator
              walletAddress={userData.walletAddress}
              onQRGenerated={handleQRGenerated}
            />
          )}

          {currentStep === "tokens" && userData.walletAddress && (
            <TokenSending
              participantId={userData.participantId}
              walletAddress={userData.walletAddress}
              onTransactionComplete={handleTransactionComplete}
            />
          )}

          {currentStep === "complete" && (
            <div className="text-center space-y-8 max-w-lg">
              <div className="text-6xl">🎉</div>
              <h2 className="text-3xl font-bold text-foreground">
                {t("common.complete")}
              </h2>
              <p className="text-lg text-muted-foreground">
                {t("common.completeDesc")}
              </p>
              {userData.walletAddress && (
                <div className="space-y-3 text-left">
                  <div className="text-sm text-muted-foreground">
                    ウォレットアドレス
                  </div>
                  <div className="font-mono break-all text-sm bg-muted/50 rounded px-3 py-2">
                    {userData.walletAddress}
                  </div>
                  <div className="flex flex-col gap-2 pt-2">
                    {userData.transactionHash && (
                      <a
                        href={`https://stellar.expert/explorer/${explorerNetwork}/tx/${userData.transactionHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline"
                      >
                        取引詳細（stellar.expert）
                      </a>
                    )}
                    {userData.walletContractId && (
                      <a
                        href={`https://stellar.expert/explorer/${explorerNetwork}/contract/${userData.walletContractId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline"
                      >
                        コントラクトウォレット（stellar.expert）
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
