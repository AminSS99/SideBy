/* eslint-disable react-refresh/only-export-components -- provider and hook form one public auth module. */
import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { useClerk, useUser } from "@clerk/clerk-react";
import { useQueryClient } from "@tanstack/react-query";
import { envConfig } from "@/config/env";
import { identifyUser, resetPostHog } from "@/lib/posthog";
import { unsubscribeCurrentDevice } from "@/hooks/usePushSubscription";
import { pwaUpdates } from "@/lib/pwa/register";

const AUTH_CACHE_KEY = "sideby.auth.cache";
const AUTH_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

interface CachedAuthState {
  userId: string;
  email: string | null;
  fullName: string | null;
  imageUrl: string | null;
  timestamp: number;
}

export interface AppUser {
  id: string;
  email: string | null;
  fullName: string | null;
  imageUrl: string | null;
}

export interface AppSession {
  userId: string;
}

interface AuthContextValue {
  session: AppSession | null;
  user: AppUser | null;
  isLoading: boolean;
  isConfigured: boolean;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readCachedAuth(): CachedAuthState | null {
  try {
    const raw = localStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedAuthState;
    if (Date.now() - parsed.timestamp > AUTH_CACHE_TTL_MS) {
      localStorage.removeItem(AUTH_CACHE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getInitialCachedUser(): AppUser | null {
  const cached = readCachedAuth();
  if (!cached) return null;
  return {
    id: cached.userId,
    email: cached.email,
    fullName: cached.fullName,
    imageUrl: cached.imageUrl,
  };
}

function writeCachedAuth(user: AppUser | null) {
  try {
    if (user) {
      const cache: CachedAuthState = {
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        imageUrl: user.imageUrl,
        timestamp: Date.now(),
      };
      localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(cache));
    } else {
      localStorage.removeItem(AUTH_CACHE_KEY);
    }
  } catch {
    // Storage might be full or unavailable
  }
}

export const AuthProvider = ({
  children,
  clerkUnavailable = false,
}: {
  children: React.ReactNode;
  clerkUnavailable?: boolean;
}) => {
  const isTestAuth =
    envConfig.canUseTestAuth &&
    typeof window !== "undefined" &&
    localStorage.getItem("sideby.test.auth") === "true";

  if (isTestAuth) {
    return <TestAuthProvider>{children}</TestAuthProvider>;
  }

  if (!envConfig.hasClerkConfig || clerkUnavailable) {
    return <UnconfiguredAuthProvider>{children}</UnconfiguredAuthProvider>;
  }

  return <ClerkAuthProvider>{children}</ClerkAuthProvider>;
};

const TestAuthProvider = ({ children }: { children: React.ReactNode }) => {
  const user = useMemo<AppUser>(() => ({
    id: "user_test_mock",
    email: "test@example.com",
    fullName: "Test Admin",
    imageUrl: null,
  }), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session: { userId: user.id },
      user,
      isLoading: false,
      isConfigured: true,
      async signInWithPassword() {},
      async signUpWithPassword() {},
      async signInWithGoogle() {},
      async signOut() {
        await unsubscribeCurrentDevice();
        localStorage.removeItem("sideby.test.auth");
        window.location.href = "/";
      },
    }),
    [user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

const UnconfiguredAuthProvider = ({ children }: { children: React.ReactNode }) => {
  const value = useMemo<AuthContextValue>(
    () => ({
      session: null,
      user: null,
      isLoading: false,
      isConfigured: false,
      async signInWithPassword() {
        throw new Error("Clerk is not configured.");
      },
      async signUpWithPassword() {
        throw new Error("Clerk is not configured.");
      },
      async signInWithGoogle() {
        throw new Error("Clerk is not configured.");
      },
      async signOut() {
        return;
      },
    }),
    [],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

const ClerkAuthProvider = ({ children }: { children: React.ReactNode }) => {
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const { signOut: clerkSignOut } = useClerk();
  const queryClient = useQueryClient();
  const [cachedUser, setCachedUser] = useState<AppUser | null>(getInitialCachedUser);

  const clerkAppUser = useMemo<AppUser | null>(() => {
    if (!isSignedIn || !clerkUser) {
      return null;
    }

    return {
      id: clerkUser.id,
      email: clerkUser.primaryEmailAddress?.emailAddress ?? null,
      fullName: clerkUser.fullName,
      imageUrl: clerkUser.imageUrl,
    };
  }, [clerkUser, isSignedIn]);

  // While Clerk is loading, show the cached user to prevent flicker. Once
  // loaded, keep the live Clerk-derived object independent from cache writes
  // so synchronizing the cache cannot trigger an authentication render loop.
  const user = isLoaded ? clerkAppUser : cachedUser;

  // Session identity is keyed only by user id: downstream providers depend
  // on the session object to trigger their loads, so a fresh object per
  // render would re-fire every fetch (the network half of the crash loop).
  const sessionUserId = user?.id ?? null;
  const session = useMemo<AppSession | null>(
    () => (sessionUserId ? { userId: sessionUserId } : null),
    [sessionUserId],
  );

  // Sync user to cache whenever it changes
  useEffect(() => {
    if (isLoaded) {
      writeCachedAuth(user);
      setCachedUser((current) => {
        if (
          current?.id === user?.id &&
          current?.email === user?.email &&
          current?.fullName === user?.fullName &&
          current?.imageUrl === user?.imageUrl
        ) {
          return current;
        }
        return user;
      });
    }
  }, [user, isLoaded]);

  // Clear cache on sign-out
  const handleSignOut = useCallback(async () => {
    // This device should stop receiving push notifications for the account.
    await unsubscribeCurrentDevice();
    writeCachedAuth(null);
    setCachedUser(null);
    // Clear React Query cache so previous account/workspace data cannot bleed over
    queryClient.clear();
    // Authenticated drafts are scoped to (account, workspace); make them
    // inaccessible on sign-out so the next account in this tab restores nothing.
    pwaUpdates.clearAuthenticatedDrafts();
    // Clear workspace and project selections to prevent stale data on next login
    try {
      localStorage.removeItem("sideby.activeWorkspaceId");
      localStorage.removeItem("sideby.activeProjectId");
      localStorage.removeItem("sideby.preferences");
      localStorage.removeItem("sideby.workspaceDraft");
      localStorage.removeItem("sideby.workspace.cache");
      localStorage.removeItem("sideby:decision-board:v1");
      const boardKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith("sideby:decision-board:")) {
          boardKeys.push(key);
        }
      }
      for (const key of boardKeys) {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
    await clerkSignOut();
  }, [clerkSignOut, queryClient]);

  useEffect(() => {
    if (user) {
      // Data minimization: the Clerk id plus email (abuse investigations); no display name.
      identifyUser(user.id, { email: user.email });
    } else if (isLoaded && !isSignedIn) {
      resetPostHog();
    }
  }, [user, isLoaded, isSignedIn]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      // If we have a cached user, we can consider auth "loaded" even before Clerk finishes
      isLoading: !isLoaded && !cachedUser,
      isConfigured: true,
      async signInWithPassword() {
        throw new Error("Use the Clerk sign-in form to authenticate.");
      },
      async signUpWithPassword() {
        throw new Error("Use the Clerk sign-up form to create an account.");
      },
      async signInWithGoogle() {
        throw new Error("Use the Clerk sign-in form to authenticate.");
      },
      async signOut() {
        await handleSignOut();
      },
    }),
    [cachedUser, handleSignOut, isLoaded, session, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useOptionalAuth = () => useContext(AuthContext);

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }

  return context;
};
