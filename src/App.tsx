import { useState, useEffect, lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider, useTheme } from "@/theme/ThemeContext.tsx";
import { AuthProvider } from "@/contexts/AuthContext.tsx";
import { AppShell } from "@/components/layout/AppShell.tsx";
import { ErrorBoundary } from "@/components/ErrorBoundary.tsx";
import { Toaster } from "@/components/ui/sonner.tsx";
import {
  registerAndroidBackButton,
  syncNativeStatusBar,
} from "@/lib/capacitorRuntime.ts";
import { DashboardPage } from "@/pages/DashboardPage.tsx";
import { PapersPage } from "@/pages/PapersPage.tsx";
import { SettingsPage } from "@/pages/SettingsPage.tsx";
import { NotFoundPage } from "@/pages/NotFoundPage.tsx";

const SolvePage = lazy(() =>
  import("@/pages/SolvePage.tsx").then((m) => ({ default: m.SolvePage })),
);
const ReviewPage = lazy(() =>
  import("@/pages/ReviewPage.tsx").then((m) => ({ default: m.ReviewPage })),
);
const AnalyticsPage = lazy(() =>
  import("@/pages/AnalyticsPage.tsx").then((m) => ({ default: m.AnalyticsPage })),
);
const VaultPage = lazy(() =>
  import("@/pages/VaultPage.tsx").then((m) => ({ default: m.VaultPage })),
);
const RedemptionPage = lazy(() =>
  import("@/pages/RedemptionPage.tsx").then((m) => ({ default: m.RedemptionPage })),
);

function CapacitorBridge() {
  const { theme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    void syncNativeStatusBar(theme);
  }, [theme]);

  useEffect(() => {
    return registerAndroidBackButton(() => {
      if (location.pathname !== "/") {
        void navigate(-1);
        return true;
      }
      return false;
    });
  }, [location.pathname, navigate]);

  return null;
}

export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5 * 60 * 1000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <CapacitorBridge />
            <ErrorBoundary>
              <AppShell>
                <Suspense
                  fallback={
                    <div className="flex h-[60vh] items-center justify-center text-xs text-[var(--ink-muted)]">
                      Loading...
                    </div>
                  }
                >
                  <Routes>
                    <Route path="/" element={<DashboardPage />} />
                    <Route path="/papers" element={<PapersPage />} />
                    <Route path="/solve" element={<SolvePage />} />
                    <Route path="/solve/:paperId" element={<SolvePage />} />
                    <Route path="/review" element={<ReviewPage />} />
                    <Route path="/review/:attemptId" element={<ReviewPage />} />
                    <Route path="/vault" element={<VaultPage />} />
                    <Route path="/redemption" element={<RedemptionPage />} />
                    <Route path="/analytics" element={<AnalyticsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </Suspense>
              </AppShell>
            </ErrorBoundary>
            <Toaster position="bottom-right" />
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
