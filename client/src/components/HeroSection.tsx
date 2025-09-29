import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Play, Star, Users, Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import heroImage from "@assets/reciclemark.png";

interface HeroSectionProps {
  onStartQuest: () => void;
}

export default function HeroSection({ onStartQuest }: HeroSectionProps) {
  const { t } = useTranslation();

  return (
    <div className="relative min-h-screen bg-gradient-to-b from-background to-secondary/20 overflow-hidden">
      {/* Background decoration */}
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-accent/5"></div>

      <div className="relative z-10 container mx-auto px-6 py-12">
        <div className="max-w-4xl mx-auto text-center space-y-8">
          {/* Hero Image */}
          <div className="w-full max-w-2xl mx-auto">
            <img
              src={heroImage}
              alt="KabaDAO Quest Adventure"
              className="w-full h-auto rounded-1xl shadow-lg"
            />
          </div>

          {/* Title and Description */}
          <div className="space-y-6">
            <h1 className="text-4xl md:text-6xl font-bold text-foreground leading-tight">
              {t("hero.title")}
              <span className="text-primary block">{t("hero.subtitle")}</span>
            </h1>

            <p className="text-xl md:text-2xl text-muted-foreground max-w-3xl mx-auto leading-relaxed">
              {t("hero.description")}
            </p>
          </div>

          {/* Call to Action */}
          <div className="space-y-4">
            <Button
              onClick={onStartQuest}
              size="lg"
              className="text-xl px-12 py-6 font-semibold hover:scale-105 transition-all duration-300"
              data-testid="button-start-quest"
            >
              <Play className="w-6 h-6 mr-3" />
              {t("hero.startButton")}
            </Button>

            <p className="text-sm text-muted-foreground">
              {t("hero.features")}
            </p>
          </div>

          {/* Quest Preview */}
          <div className="mt-16 bg-card/60 backdrop-blur border border-card-border rounded-2xl p-8">
            <h3 className="text-2xl font-bold text-foreground mb-6">
              {t("quests.title")}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 text-center">
              {[
                { id: 1, titleKey: "quests.quest1.title", icon: "🔐" },
                { id: 2, titleKey: "quests.quest2.title", icon: "📧" },
                { id: 3, titleKey: "quests.quest3.title", icon: "🎨" },
                { id: 4, titleKey: "quests.quest4.title", icon: "📱" },
                { id: 5, titleKey: "quests.quest5.title", icon: "💰" },
              ].map((quest) => (
                <div
                  key={quest.id}
                  className="bg-background/80 border border-border rounded-xl p-4 space-y-2 hover-elevate transition-all duration-300"
                >
                  <div className="text-3xl">{quest.icon}</div>
                  <div className="text-sm font-semibold text-foreground">
                    Quest {quest.id}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {t(quest.titleKey)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
