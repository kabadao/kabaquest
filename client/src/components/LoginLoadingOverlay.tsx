import { Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export function LoginLoadingOverlay() {
  const { isAuthenticating } = useAuth();

  if (!isAuthenticating) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur">
      <div className="flex flex-col items-center space-y-3 text-center">
        <div className="rounded-full border-4 border-border/60 p-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
        <p className="text-sm text-muted-foreground">
          パスキーを確認しています…
        </p>
      </div>
    </div>
  );
}
