import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Coffee, Star, Gift, CheckCircle2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import hippoMascot from "@assets/generated_images/Hippo_mascot_character_f90271b7.png";

interface CoffeeTastingProps {
  walletAddress: string;
  onTastingComplete: (rewardTokens: number) => void;
  isLoading?: boolean;
}

const coffeeTypes = [
  {
    id: "medium",
    name: { ja: "ミディアムロースト", en: "Medium Roast", hi: "मीडियम रोस्ट" },
    description: {
      ja: "バランスの取れた味わい",
      en: "Balanced flavor",
      hi: "संतुलित स्वाद",
    },
    tokens: 30,
    color: "#8B4513",
  },
];

export default function CoffeeTasting({
  walletAddress,
  onTastingComplete,
  isLoading = false,
}: CoffeeTastingProps) {
  const { t, i18n } = useTranslation();
  const [selectedCoffee, setSelectedCoffee] = useState<string>("");
  const [rating, setRating] = useState<number>(0);
  const [tastingStep, setTastingStep] = useState<
    "select" | "tasting" | "rating" | "complete"
  >("select");
  const [rewardTokens, setRewardTokens] = useState<number>(0);
  const { toast } = useToast();

  const handleCoffeeSelect = (coffeeId: string) => {
    setSelectedCoffee(coffeeId);
    setTastingStep("tasting");

    // Simulate coffee preparation time
    setTimeout(() => {
      setTastingStep("rating");
    }, 3000);
  };

  const handleRating = (stars: number) => {
    setRating(stars);
  };

  const handleTastingSubmit = async () => {
    if (rating === 0) {
      toast({
        title: t("coffee.ratingRequired"),
        description: t("coffee.ratingRequiredDesc"),
        variant: "destructive",
      });
      return;
    }

    const selectedCoffeeData = coffeeTypes.find((c) => c.id === selectedCoffee);
    if (!selectedCoffeeData) return;

    // Calculate bonus tokens based on rating
    const baseTokens = selectedCoffeeData.tokens;
    const bonusTokens = rating >= 4 ? 10 : rating >= 3 ? 5 : 0;
    const totalTokens = baseTokens;

    setRewardTokens(totalTokens);
    setTastingStep("complete");

    toast({
      title: t("coffee.tastingComplete"),
      description: `${totalTokens} ${t("coffee.tokensEarned")}`,
    });

    // Store the result but don't auto-transition
    // User will click "Next Quest" button
  };

  const shortenAddress = (address: string) => {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const getCurrentLanguage = () => {
    return i18n.language as keyof (typeof coffeeTypes)[0]["name"];
  };

  if (tastingStep === "complete") {
    return (
      <Card className="w-full max-w-lg mx-auto">
        <CardContent className="pt-8 text-center space-y-6">
          <div className="w-24 h-24 mx-auto mb-4">
            <img
              src={hippoMascot}
              alt="Hippo Mascot"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="w-16 h-16 mx-auto rounded-full bg-accent/20 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8 text-accent" />
          </div>
          <h3 className="text-2xl font-bold text-accent">
            {t("coffee.tastingComplete")}
          </h3>
          <div className="space-y-2">
            <p className="text-lg font-semibold">
              30KAS {t("coffee.tokensEarned")}
            </p>
            <p className="text-muted-foreground">
              {t("coffee.thanksForTasting")}
            </p>
          </div>
          <div className="flex justify-center space-x-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`w-6 h-6 ${
                  star <= rating
                    ? "fill-yellow-400 text-yellow-400"
                    : "text-gray-300"
                }`}
              />
            ))}
          </div>

          <Button
            onClick={() => onTastingComplete(rewardTokens)}
            className="w-full text-lg py-6"
            data-testid="button-next-quest"
          >
            {t("common.nextQuest")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-lg mx-auto">
      <CardHeader className="text-center">
        <div className="w-16 h-16 mx-auto rounded-full bg-primary/20 flex items-center justify-center mb-4">
          <Coffee className="w-8 h-8 text-primary" />
        </div>
        <CardTitle className="text-2xl font-bold">
          {t("coffee.title")}
        </CardTitle>
        <CardDescription>{t("coffee.description")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {tastingStep === "select" && (
          <>
            <div className="bg-card border border-card-border rounded-lg p-4 mb-4">
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">
                  {t("coffee.wallet")}:
                </span>
                <Badge variant="outline" data-testid="text-wallet-address">
                  {shortenAddress(walletAddress)}
                </Badge>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-center">
                {t("coffee.selectCoffee")}
              </h3>
              {coffeeTypes.map((coffee) => (
                <Card
                  key={coffee.id}
                  className={`cursor-pointer transition-all hover:shadow-md ${
                    selectedCoffee === coffee.id ? "ring-2 ring-primary" : ""
                  }`}
                  onClick={() => handleCoffeeSelect(coffee.id)}
                  data-testid={`coffee-option-${coffee.id}`}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <div
                          className="w-4 h-4 rounded-full"
                          style={{ backgroundColor: coffee.color }}
                        />
                        <div>
                          <h4 className="font-medium">
                            {coffee.name[getCurrentLanguage()]}
                          </h4>
                          <p className="text-sm text-muted-foreground">
                            {coffee.description[getCurrentLanguage()]}
                          </p>
                        </div>
                      </div>
                      <Badge variant="secondary">+{coffee.tokens} KABA</Badge>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        )}

        {tastingStep === "tasting" && (
          <div className="text-center space-y-6">
            <div className="w-20 h-20 mx-auto rounded-full bg-primary/20 flex items-center justify-center animate-pulse">
              <Coffee className="w-10 h-10 text-primary" />
            </div>
            <div>
              <h3 className="text-xl font-semibold mb-2">
                {t("coffee.preparing")}
              </h3>
              <p className="text-muted-foreground">
                {t("coffee.preparingDesc")}
              </p>
            </div>
          </div>
        )}

        {tastingStep === "rating" && (
          <div className="space-y-6">
            <div className="text-center">
              <h3 className="text-xl font-semibold mb-2">
                {t("coffee.rateExperience")}
              </h3>
              <p className="text-muted-foreground">
                {t("coffee.rateExperienceDesc")}
              </p>
            </div>

            <div className="flex justify-center space-x-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  onClick={() => handleRating(star)}
                  className="p-1 rounded hover:bg-muted transition-colors"
                  data-testid={`star-${star}`}
                >
                  <Star
                    className={`w-8 h-8 ${
                      star <= rating
                        ? "fill-yellow-400 text-yellow-400"
                        : "text-gray-300 hover:text-yellow-200"
                    }`}
                  />
                </button>
              ))}
            </div>

            {rating > 0 && (
              <div className="text-center space-y-4">
                <p className="text-sm text-muted-foreground">
                  {rating >= 4 && t("coffee.excellentRating")}
                  {rating === 3 && t("coffee.goodRating")}
                  {rating <= 2 && t("coffee.thankYouRating")}
                </p>

                <Button
                  onClick={handleTastingSubmit}
                  className="w-full"
                  data-testid="button-submit-rating"
                >
                  <Gift className="w-4 h-4 mr-2" />
                  {t("coffee.submitAndClaim")}
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
