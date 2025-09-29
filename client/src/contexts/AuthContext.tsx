import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "wouter";
import {
  clearAuthToken,
  loadStoredAuthToken,
  setAuthToken,
} from "@/lib/authToken";

export interface AuthUser {
  id: string;
  walletAddress: string;
  walletContractId?: string;
  displayName?: string;
  credentialId?: string;
  questProgress: Record<string, unknown>;
}

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  token: string | null;
  login: (userData: AuthUser, token?: string | null) => void;
  logout: () => void;
  isAuthenticating: boolean;
  setAuthenticating: (value: boolean) => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [, navigate] = useLocation();

  const login = (userData: AuthUser, authToken?: string | null) => {
    setUser(userData);
    if (authToken) {
      setTokenState(authToken);
      setAuthToken(authToken);
    }
    setIsAuthenticating(false);
  };

  const logout = () => {
    setUser(null);
    setTokenState(null);
    clearAuthToken();
    setIsAuthenticating(false);
    navigate("/", { replace: true });
  };

  useEffect(() => {
    const stored = loadStoredAuthToken();
    if (stored) {
      const { token: storedToken, payload } = stored;
      setTokenState(storedToken);
      setUser((prev) =>
        prev ?? {
          id: payload.participantId,
          walletAddress: payload.walletAddress ?? "",
          walletContractId: payload.walletContractId ?? undefined,
          displayName: payload.displayName ?? undefined,
          credentialId: payload.credentialId ?? undefined,
          questProgress: (payload.questProgress ?? {}) as Record<string, unknown>,
        }
      );
    }
  }, []);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      isAuthenticated: !!user,
      token,
      login,
      logout,
      isAuthenticating,
      setAuthenticating: setIsAuthenticating,
    }),
    [user, token, isAuthenticating]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
