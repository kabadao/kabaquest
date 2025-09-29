import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Mail, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";

interface EmailCollectionProps {
  participantId: string;
  onEmailSubmit: (email: string) => void;
  isLoading?: boolean;
  initialEmail?: string | null;
}

function sanitizeEmail(value?: string | null): string {
  if (!value) {
    return "";
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase().endsWith("@temp.local")) {
    return "";
  }
  return trimmed;
}

export default function EmailCollection({ participantId, onEmailSubmit, isLoading = false, initialEmail }: EmailCollectionProps) {
  const [email, setEmail] = useState(() => sanitizeEmail(initialEmail));
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const { t } = useTranslation();
  const previousParticipantId = useRef<string | null>(null);

  useEffect(() => {
    if (!participantId) {
      return;
    }

    let isActive = true;

    if (previousParticipantId.current !== participantId) {
      previousParticipantId.current = participantId;
      const candidate = sanitizeEmail(initialEmail);
      setEmail(candidate);
      setIsSubmitted(false);
      setIsSubmitting(false);
    } else {
      const candidate = sanitizeEmail(initialEmail);
      if (candidate) {
        setEmail((currentEmail) => currentEmail || candidate);
      }
    }

    const loadParticipantEmail = async () => {
      try {
        const response = await fetch(
          `/api/participant/${encodeURIComponent(participantId)}`,
          {
            credentials: "include",
          }
        );

        if (!response.ok) {
          return;
        }

        const participant = (await response.json()) as {
          email?: string | null;
        };
        const rawEmail = sanitizeEmail(participant.email);

        if (isActive && rawEmail) {
          setEmail((currentEmail) => currentEmail || rawEmail);
        }
      } catch (error) {
        if (isActive) {
          console.error("Failed to load participant email:", error);
        }
      }
    };

    loadParticipantEmail();

    return () => {
      isActive = false;
    };
  }, [participantId, initialEmail]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!email || !email.includes("@")) {
      toast({
        title: t('common.errors.invalidEmail'),
        description: t('common.errors.invalidEmailDesc'),
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    
    try {
      const response = await fetch("/api/participant/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ participantId, email }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.error || response.statusText);
      }

      setIsSubmitted(true);
      toast({
        title: t('email.updated', { defaultValue: 'Email updated' }),
        description: t('email.updatedDesc', { defaultValue: 'Your email has been saved.' }),
      });
    } catch (error) {
      console.error("Email submission failed:", error);
      const description =
        error instanceof Error && error.message === "Email is already registered"
          ? t('email.duplicate', {
              defaultValue: 'このメールアドレスは既に登録されています。別のメールアドレスをご利用ください。',
            })
          : error instanceof Error
            ? error.message
            : t('common.errors.tryAgain', { defaultValue: '再度お試しください。' });
      toast({
        title: t('email.updateFailed', { defaultValue: 'メール更新に失敗しました' }),
        description,
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSubmitted) {
    return (
      <Card className="w-full max-w-md mx-auto">
        <CardContent className="pt-8 text-center space-y-6">
          <div className="w-16 h-16 mx-auto rounded-full bg-accent/20 flex items-center justify-center">
            <Check className="w-8 h-8 text-accent" />
          </div>
          <h3 className="text-lg font-semibold text-accent">{t('email.verified')}</h3>
          <p className="text-muted-foreground">{t('email.verifiedDesc')} {email}</p>
          
          <Button 
            onClick={() => onEmailSubmit(email)}
            className="w-full"
            data-testid="button-next-quest"
          >
            {t('common.nextQuest')}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader className="text-center">
        <div className="w-12 h-12 mx-auto rounded-full bg-primary/20 flex items-center justify-center mb-4">
          <Mail className="w-6 h-6 text-primary" />
        </div>
        <CardTitle className="text-xl font-bold">{t('email.title')}</CardTitle>
        <CardDescription>
          {t('email.description')}
        </CardDescription>
      </CardHeader>
      
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Input
              type="email"
              placeholder={t('email.placeholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isLoading || isSubmitting}
              data-testid="input-email"
              className="text-center"
            />
          </div>
          
          <Button 
            type="submit" 
            className="w-full"
            disabled={isLoading || isSubmitting || !email}
            data-testid="button-submit-email"
          >
            {isSubmitting ? "Updating..." : t('email.button')}
          </Button>
        </form>
        
        <div className="text-xs text-muted-foreground text-center mt-4">
          <p>{t('email.privacy1')}</p>
          <p>{t('email.privacy2')}</p>
        </div>
      </CardContent>
    </Card>
  );
}
