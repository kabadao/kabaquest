import { Switch, Route, Router as WouterRouter } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import Footer from "@/components/Footer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AuthProvider } from "@/contexts/AuthContext";
import Home from "@/pages/Home";
import NotFound from "@/pages/not-found";
import AdminLoginPage from "@/pages/admin/LoginPage";
import AdminScanPage from "@/pages/admin/ScanPage";
import AdminDistributePage from "@/pages/admin/DistributePage";
import FaucetConfigPage from "@/pages/admin/FaucetConfigPage";
import "./i18n";

function AppRouter() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/admin" component={AdminLoginPage} />
      <Route path="/admin/login" component={AdminLoginPage} />
      <Route path="/admin/scan" component={AdminScanPage} />
      <Route path="/admin/distribute" component={AdminDistributePage} />
      <Route path="/admin/faucet" component={FaucetConfigPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="light">
        <AuthProvider>
          <TooltipProvider>
            <Toaster />
            <div className="min-h-screen flex flex-col">
              <div className="flex-1">
                <WouterRouter base={base}>
                  <AppRouter />
                </WouterRouter>
              </div>
              <div className="border-t px-4 py-3 text-center text-sm text-muted-foreground">
                本サービスはブロックチェーンを利用した実験的サイトであり、testnet上に保存されたデータは定期的にリセットされます。
              </div>
              <Footer />
            </div>
          </TooltipProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
