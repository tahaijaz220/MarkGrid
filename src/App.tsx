import { useState, useEffect, lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider, useTheme } from "@/theme/ThemeContext.tsx";
import { AuthProvider, useAuth } from "@/contexts/AuthContext.tsx";
import { AppShell } from "@/components/layout/AppShell.tsx";
import { ErrorBoundary } from "@/components/ErrorBoundary.tsx";
import { Toaster } from "@/components/ui/sonner.tsx";
import {
  registerAndroidBackButton,
  syncNativeStatusBar,
} from "@/lib/capacitorRuntime.ts";
import {
  DEFAULT_STUDENT_PROFILE,
  fetchStudentProfile,
  type StudentProfile,
} from "@/lib/studentProfile.ts";
import { LandingPage } from "@/pages/LandingPage.tsx";
import { OnboardingPage } from "@/pages/OnboardingPage.tsx";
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

function FullscreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-xs text-[var(--ink-muted)]">
      Loading...
    </div>
  );
}

function WorkspaceShellLayout({
  requireOnboarding,
}: {
  requireOnboarding: boolean;
}) {
  if (requireOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="flex h-[60vh] items-center justify-center text-xs text-[var(--ink-muted)]">
            Loading...
          </div>
        }
      >
        <Outlet />
      </Suspense>
    </AppShell>
  );
}

export function AppRoutes() {
  const {
    user,
    loading: authLoading,
    isClerkEnabled,
    openSignIn,
    openSignUp,
    startDemoSession,
  } = useAuth();
  const navigate = useNavigate();

  const [profileState, setProfileState] = useState<{
    userId: string | null;
    profile: StudentProfile | null;
  }>({ userId: null, profile: null });

  const profile = user && profileState.userId === user.id ? profileState.profile : null;
  const profileLoading = Boolean(user && profileState.userId !== user.id);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;
    fetchStudentProfile(user.id)
      .then((loaded) => {
        if (!cancelled) {
          setProfileState({ userId: user.id, profile: loaded });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProfileState({ userId: user.id, profile: DEFAULT_STUDENT_PROFILE });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleLandingGetStarted = () => {
    if (user) {
      if (profile && !profile.onboarding_completed) {
        void navigate("/onboarding");
      } else {
        void navigate("/dashboard");
      }
      return;
    }
    if (isClerkEnabled) {
      openSignUp();
      return;
    }
    startDemoSession?.();
    void navigate("/onboarding");
  };

  const handleLandingSignIn = () => {
    if (user) {
      void navigate("/dashboard");
      return;
    }
    if (isClerkEnabled) {
      openSignIn();
      return;
    }
    startDemoSession?.();
    void navigate("/dashboard");
  };

  const renderRootGate = () => {
    if (authLoading) {
      return <FullscreenLoader />;
    }
    if (!user) {
      return (
        <LandingPage
          onGetStarted={handleLandingGetStarted}
          onSignIn={handleLandingSignIn}
        />
      );
    }
    if (profileLoading || !profile) {
      return <FullscreenLoader />;
    }
    if (!profile.onboarding_completed) {
      return <Navigate to="/onboarding" replace />;
    }
    return (
      <AppShell>
        <DashboardPage />
      </AppShell>
    );
  };

  return (
    <Routes>
      <Route path="/" element={renderRootGate()} />
      <Route
        path="/welcome"
        element={
          <LandingPage
            onGetStarted={handleLandingGetStarted}
            onSignIn={handleLandingSignIn}
          />
        }
      />
      <Route
        path="/onboarding"
        element={
          <OnboardingPage
            onCompleted={(completedProfile) => {
              setProfileState({
                userId: user?.id ?? null,
                profile: completedProfile,
              });
            }}
          />
        }
      />
      <Route
        element={
          <WorkspaceShellLayout
            requireOnboarding={Boolean(
              user && !profileLoading && profile && !profile.onboarding_completed,
            )}
          />
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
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
      </Route>
    </Routes>
  );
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
              <AppRoutes />
            </ErrorBoundary>
            <Toaster position="bottom-right" />
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
