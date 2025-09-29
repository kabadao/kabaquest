import { Wallet, LogOut, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "react-i18next";

export function LoginStatusHeader() {
  const { user, isAuthenticated, logout } = useAuth();
  const { t } = useTranslation();

  console.log(
    "LoginStatusHeader - isAuthenticated:",
    isAuthenticated,
    "user:",
    user
  );

  if (!isAuthenticated || !user) {
    return null;
  }

  const formatWalletAddress = (address: string) => {
    if (!address) return "";
    return `${address.slice(0, 4)}...${address.slice(-4)}`;
  };

  const formatContractId = (id?: string) => {
    if (!id) return "";
    return `${id.slice(0, 6)}...${id.slice(-6)}`;
  };

  return (
    <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 p-2 rounded">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="flex items-center space-x-2 bg-background/80 backdrop-blur border-border"
            data-testid="button-login-status"
          >
            <User className="h-4 w-4" />
            <div className="flex flex-col items-start text-left">
              <div>
                <span className="hidden sm:inline">{user.displayName}　</span>
                {user.walletContractId && (
                  <span className="hidden sm:inline text-xs text-muted-foreground">
                    {formatContractId(user.walletContractId)}
                  </span>
                )}
              </div>
            </div>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="space-y-1">
          {user.walletContractId && (
            <div className="px-3 py-2 text-left text-sm">
              <div className="items-center pb-5">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">
                  {t("passkey.smartWalletId", {
                    defaultValue: "UserName",
                  })}
                </p>
                <p className="font-mono break-words text-foreground">
                  {user.displayName}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide">
                  {t("passkey.smartWalletId", {
                    defaultValue: "Smart Wallet",
                  })}
                </p>
                <p className="font-mono break-words text-foreground">
                  <a
                    href={`https://stellar.expert/explorer/testnet/contract/${user.walletContractId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {user.walletContractId}
                  </a>
                </p>
              </div>
            </div>
          )}
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault();
              logout();
            }}
            className="flex items-center space-x-2 cursor-pointer text-destructive"
            data-testid="button-logout"
          >
            <LogOut className="h-4 w-4" />
            <span>{t("common.logout", { defaultValue: "Logout" })}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
