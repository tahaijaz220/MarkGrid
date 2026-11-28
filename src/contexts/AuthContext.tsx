import React, { createContext, useContext, useEffect, useMemo, useCallback, useState } from "react";
import {
  ClerkProvider,
  useAuth as useClerkAuth,
  useClerk,
  useUser,
} from "@clerk/react";
import { shadcn } from "@clerk/ui/themes";
import { setAuthTokenProvider } from "@/lib/authTokenBridge.ts";
import { removeAuthToken } from "@/lib/storageAdapter.ts";

export interface AuthUserProfile {
  id: string;
  email: string | null;
  fullName: string | null;
  imageUrl: string | null;
}

export interface AuthContextType {
  user: AuthUserProfile | null;
  loading: boolean;
  isClerkEnabled: boolean;
  signOut: () => Promise<void>;
  openSignIn: () => void;
  openSignUp: () => void;
  openUserProfile: () => void;
  startDemoSession?: (name?: string) => AuthUserProfile;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() || "";
const DEMO_USER_STORAGE_KEY = "markgrid.auth.demo_user";

function readStoredDemoUser(): AuthUserProfile | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(DEMO_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUserProfile>;
    if (!parsed || typeof parsed.id !== "string" || !parsed.id) return null;
    return {
      id: parsed.id,
      email: parsed.email ?? null,
      fullName: parsed.fullName ?? null,
      imageUrl: parsed.imageUrl ?? null,
    };
  } catch {
    return null;
  }
}

function writeStoredDemoUser(user: AuthUserProfile | null): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (user) {
      window.localStorage.setItem(DEMO_USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function createDemoUser(name?: string): AuthUserProfile {
  const trimmed = name?.trim();
  return {
    id: "local-student",
    email: "student@markgrid.local",
    fullName: trimmed || "Cambridge Student",
    imageUrl: null,
  };
}

const CLERK_APPEARANCE = {
  theme: shadcn,
  elements: {
    cardBox: "shadow-none border border-[var(--border-hairline)]",
    popoverBox: "shadow-none border border-[var(--border-hairline)]",
  },
};

function ClerkAuthBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded: authLoaded, getToken } = useClerkAuth();
  const { isLoaded: userLoaded, user: clerkUser } = useUser();
  const { signOut: clerkSignOut, openSignIn, openSignUp, openUserProfile } = useClerk();
  const [localUser, setLocalUser] = useState<AuthUserProfile | null>(() => readStoredDemoUser());
  const [clerkTimedOut, setClerkTimedOut] = useState(false);

  const clerkReady = authLoaded && userLoaded;

  useEffect(() => {
    if (clerkReady) {
      return;
    }
    const timer = window.setTimeout(() => {
      setClerkTimedOut(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [clerkReady]);

  useEffect(() => {
    setAuthTokenProvider(async () => {
      try {
        return await getToken();
      } catch {
        return null;
      }
    });
    return () => {
      setAuthTokenProvider(null);
    };
  }, [getToken]);

  const startDemoSession = useCallback((name?: string) => {
    const demoUser = createDemoUser(name);
    writeStoredDemoUser(demoUser);
    setLocalUser(demoUser);
    return demoUser;
  }, []);

  const signOut = useCallback(async () => {
    writeStoredDemoUser(null);
    setLocalUser(null);
    try {
      await clerkSignOut();
    } catch {
      // ignore if Clerk did not initialize
    }
    await removeAuthToken();
  }, [clerkSignOut]);

  const mappedUser = useMemo<AuthUserProfile | null>(() => {
    if (clerkUser) {
      return {
        id: clerkUser.id,
        email: clerkUser.primaryEmailAddress?.emailAddress ?? null,
        fullName: clerkUser.fullName ?? clerkUser.firstName ?? null,
        imageUrl: clerkUser.imageUrl ?? null,
      };
    }
    if (clerkTimedOut && !clerkReady) {
      return localUser;
    }
    return null;
  }, [clerkReady, clerkTimedOut, clerkUser, localUser]);

  const effectiveClerkEnabled = !clerkTimedOut || clerkReady;

  const value = useMemo<AuthContextType>(
    () => ({
      user: mappedUser,
      loading: !clerkReady && !clerkTimedOut,
      isClerkEnabled: effectiveClerkEnabled,
      signOut,
      openSignIn: () => {
        if (!effectiveClerkEnabled) {
          startDemoSession();
          return;
        }
        openSignIn();
      },
      openSignUp: () => {
        if (!effectiveClerkEnabled) {
          startDemoSession();
          return;
        }
        openSignUp({
          forceRedirectUrl: "/onboarding",
          fallbackRedirectUrl: "/onboarding",
        });
      },
      openUserProfile: () => {
        if (effectiveClerkEnabled) {
          openUserProfile();
        }
      },
      startDemoSession,
    }),
    [
      clerkReady,
      clerkTimedOut,
      effectiveClerkEnabled,
      mappedUser,
      openSignIn,
      openSignUp,
      openUserProfile,
      signOut,
      startDemoSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

class ClerkErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [localUser, setLocalUser] = useState<AuthUserProfile | null>(() =>
    CLERK_PUBLISHABLE_KEY ? null : readStoredDemoUser(),
  );

  const startDemoSession = useCallback((name?: string) => {
    const nextUser = createDemoUser(name);
    writeStoredDemoUser(nextUser);
    setLocalUser(nextUser);
    return nextUser;
  }, []);

  const localSignOut = useCallback(async () => {
    writeStoredDemoUser(null);
    setLocalUser(null);
    await removeAuthToken();
  }, []);

  const fallbackValue = useMemo<AuthContextType>(
    () => ({
      user: localUser,
      loading: false,
      isClerkEnabled: false,
      signOut: localSignOut,
      openSignIn: () => {
        startDemoSession();
      },
      openSignUp: () => {
        startDemoSession();
      },
      openUserProfile: () => {},
      startDemoSession,
    }),
    [localSignOut, localUser, startDemoSession],
  );

  const fallbackProvider = (
    <AuthContext.Provider value={fallbackValue}>
      {children}
    </AuthContext.Provider>
  );

  if (!CLERK_PUBLISHABLE_KEY) {
    return fallbackProvider;
  }

  return (
    <ClerkErrorBoundary fallback={fallbackProvider}>
      <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} appearance={CLERK_APPEARANCE}>
        <ClerkAuthBridge>{children}</ClerkAuthBridge>
      </ClerkProvider>
    </ClerkErrorBoundary>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
