import React, { createContext, useContext, useEffect, useMemo, useCallback } from "react";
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
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() || "";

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

  const signOut = useCallback(async () => {
    await clerkSignOut();
    await removeAuthToken();
  }, [clerkSignOut]);

  const mappedUser = useMemo<AuthUserProfile | null>(() => {
    if (!clerkUser) return null;
    return {
      id: clerkUser.id,
      email: clerkUser.primaryEmailAddress?.emailAddress ?? null,
      fullName: clerkUser.fullName ?? clerkUser.firstName ?? null,
      imageUrl: clerkUser.imageUrl ?? null,
    };
  }, [clerkUser]);

  const value = useMemo<AuthContextType>(
    () => ({
      user: mappedUser,
      loading: !authLoaded || !userLoaded,
      isClerkEnabled: true,
      signOut,
      openSignIn: () => openSignIn(),
      openSignUp: () => openSignUp(),
      openUserProfile: () => openUserProfile(),
    }),
    [authLoaded, mappedUser, openSignIn, openSignUp, openUserProfile, signOut, userLoaded],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const fallbackValue = useMemo<AuthContextType>(
    () => ({
      user: null,
      loading: false,
      isClerkEnabled: false,
      signOut: async () => {
        await removeAuthToken();
      },
      openSignIn: () => {},
      openSignUp: () => {},
      openUserProfile: () => {},
    }),
    [],
  );

  if (!CLERK_PUBLISHABLE_KEY) {
    return (
      <AuthContext.Provider value={fallbackValue}>
        {children}
      </AuthContext.Provider>
    );
  }

  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} appearance={CLERK_APPEARANCE}>
      <ClerkAuthBridge>{children}</ClerkAuthBridge>
    </ClerkProvider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
