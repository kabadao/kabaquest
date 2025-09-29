import { Check, Circle, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

export interface Quest {
  id: number;
  title: string;
  description: string;
  status: "locked" | "available" | "in-progress" | "completed";
}

interface QuestProgressProps {
  quests: Quest[];
  currentQuestId: number;
  onQuestSelect: (questId: number) => void;
}

export default function QuestProgress({ quests, currentQuestId, onQuestSelect }: QuestProgressProps) {
  const { t } = useTranslation();

  return (
    <div className="w-full bg-card border border-card-border rounded-2xl p-6 mb-8">
      <h2 className="text-2xl font-bold text-foreground mb-6">{t('quests.title')}</h2>
      
      <div className="flex flex-col space-y-4">
        {quests.map((quest, index) => (
          <div key={quest.id} className="flex items-center space-x-4">
            {/* Quest Number/Status Icon */}
            <div 
              className={cn(
                "w-12 h-12 rounded-full flex items-center justify-center border-2 transition-all duration-300",
                quest.status === "completed" && "bg-accent text-accent-foreground border-accent",
                quest.status === "in-progress" && "bg-primary text-primary-foreground border-primary animate-pulse",
                quest.status === "available" && "bg-background text-foreground border-border hover-elevate cursor-pointer",
                quest.status === "locked" && "bg-muted text-muted-foreground border-muted"
              )}
              onClick={() => quest.status === "available" && onQuestSelect(quest.id)}
              data-testid={`quest-status-${quest.id}`}
            >
              {quest.status === "completed" && <Check className="w-6 h-6" />}
              {quest.status === "in-progress" && <Circle className="w-6 h-6 fill-current" />}
              {quest.status === "available" && <span className="font-bold">{quest.id}</span>}
              {quest.status === "locked" && <Lock className="w-6 h-6" />}
            </div>

            {/* Quest Details */}
            <div className="flex-1">
              <h3 className={cn(
                "font-semibold text-lg",
                quest.status === "completed" && "text-accent",
                quest.status === "in-progress" && "text-primary",
                quest.status === "available" && "text-foreground",
                quest.status === "locked" && "text-muted-foreground"
              )}>
                {quest.title}
              </h3>
              <p className="text-sm text-muted-foreground">{quest.description}</p>
            </div>

            {/* Connection Line */}
            {index < quests.length - 1 && (
              <div className="absolute left-6 mt-16 w-0.5 h-8 bg-border"></div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}