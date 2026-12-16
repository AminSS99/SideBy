/* eslint-disable react-refresh/only-export-components -- provider and hook form one public workspace module. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";

const ACTIVE_WORKSPACE_KEY = "sideby.activeWorkspaceId";
const WORKSPACE_CACHE_KEY = "sideby.workspace.cache";
const WORKSPACE_CACHE_TTL_MS = 1000 * 60 * 5; // 5 minutes

interface CachedWorkspaces {
  userId: string;
  workspaces: WorkspaceRecord[];
  activeWorkspaceId: string | null;
  timestamp: number;
}

export interface WorkspaceRecord {
  id: string;
  ownerId: string;
  ownerType: "user" | "org";
  name: string;
  slug: string;
  plan: "free" | "pro" | "team" | "business";
  snapsolveWorkspaceId: string | null;
  snapsolveWorkspaceSlug: string | null;
  snapsolveWorkspaceStatus: string | null;
  snapsolveSyncError: string | null;
  createdAt: string;
  updatedAt: string;
}

interface WorkspaceContextValue {
  workspaces: WorkspaceRecord[];
  activeWorkspace: WorkspaceRecord | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  setActiveWorkspaceId: (id: string | null) => void;
  needsOnboarding: boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

function readStoredWorkspaceId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    return null;
  }
}

function storeWorkspaceId(id: string | null) {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
    }
  } catch {
    // Storage might be unavailable
  }
}

function readCachedWorkspaces(userId: string | null): WorkspaceRecord[] | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(WORKSPACE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWorkspaces>;
    if (typeof parsed.userId !== "string" || parsed.userId !== userId) {
      localStorage.removeItem(WORKSPACE_CACHE_KEY);
      return null;
    }
    if (!parsed.timestamp || Date.now() - parsed.timestamp > WORKSPACE_CACHE_TTL_MS) {
      localStorage.removeItem(WORKSPACE_CACHE_KEY);
      return null;
    }
    return Array.isArray(parsed.workspaces) ? parsed.workspaces : null;
  } catch {
    return null;
  }
}

function writeCachedWorkspaces(
  userId: string | null,
  workspaces: WorkspaceRecord[],
  activeWorkspaceId: string | null,
) {
  try {
    if (userId && workspaces.length > 0) {
      const cache: CachedWorkspaces = {
        userId,
        workspaces,
        activeWorkspaceId,
        timestamp: Date.now(),
      };
      localStorage.setItem(WORKSPACE_CACHE_KEY, JSON.stringify(cache));
    } else {
      localStorage.removeItem(WORKSPACE_CACHE_KEY);
    }
  } catch {
    // Storage might be unavailable
  }
}

function clearCachedWorkspaces() {
  try {
    localStorage.removeItem(WORKSPACE_CACHE_KEY);
  } catch {
    // Ignore
  }
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const WorkspaceProvider = ({ children }: { children: React.ReactNode }) => {
  const { session, isLoading: authLoading } = useAuth();
  const { pathname } = useLocation();
  const sessionUserId = session?.userId ?? null;
  const shouldLoadWorkspaces = pathname.startsWith("/onboarding") || pathname === "/app" || pathname.startsWith("/app/");
  const initialCachedWorkspaces = useMemo(() => readCachedWorkspaces(sessionUserId), [sessionUserId]);
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>(initialCachedWorkspaces ?? []);
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string | null>(() =>
    sessionUserId ? readStoredWorkspaceId() : null,
  );
  const [isLoading, setIsLoading] = useState(!initialCachedWorkspaces);
  const [error, setError] = useState<string | null>(null);
  const fetchAttemptRef = useRef(0);
  const prevUserIdRef = useRef<string | null>(sessionUserId);

  useEffect(() => {
    if (prevUserIdRef.current === sessionUserId) return;
    prevUserIdRef.current = sessionUserId;
    if (!sessionUserId) {
      setWorkspaces([]);
      setActiveWorkspaceIdState(null);
      storeWorkspaceId(null);
      clearCachedWorkspaces();
      return;
    }
    const nextCached = readCachedWorkspaces(sessionUserId);
    setWorkspaces(nextCached ?? []);
    if (!nextCached) {
      setActiveWorkspaceIdState(null);
      storeWorkspaceId(null);
    }
  }, [sessionUserId]);

  const applyWorkspaceData = useCallback((data: WorkspaceRecord[], userId: string | null) => {
    setWorkspaces(data);

    const storedId = readStoredWorkspaceId();
    const validStored = data.find((w) => w.id === storedId);
    if (validStored) {
      setActiveWorkspaceIdState(storedId);
      writeCachedWorkspaces(userId, data, storedId);
    } else if (data.length > 0) {
      setActiveWorkspaceIdState(data[0].id);
      storeWorkspaceId(data[0].id);
      writeCachedWorkspaces(userId, data, data[0].id);
    } else {
      setActiveWorkspaceIdState(null);
      storeWorkspaceId(null);
      writeCachedWorkspaces(userId, [], null);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!sessionUserId) {
      setWorkspaces([]);
      setError(null);
      setIsLoading(false);
      clearCachedWorkspaces();
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      // Keep workspace retry behavior at the provider level to avoid request amplification.
      const res = await apiFetch(buildApiUrl("/api/workspaces"), {}, { retries: 0 });
      const data = (await res.json()) as { workspaces: WorkspaceRecord[] };
      applyWorkspaceData(data.workspaces, sessionUserId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspaces.");
      setWorkspaces([]);
    } finally {
      setIsLoading(false);
    }
  }, [sessionUserId, applyWorkspaceData]);

  useEffect(() => {
    if (authLoading) return;
    if (!sessionUserId) {
      setWorkspaces([]);
      setIsLoading(false);
      clearCachedWorkspaces();
      return;
    }
    if (!shouldLoadWorkspaces) {
      // Workspace data is only needed by authenticated app/onboarding routes.
      setIsLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;

    const fetchWorkspaces = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const res = await apiFetch(
          buildApiUrl("/api/workspaces"),
          {},
          { retries: 3, retryDelay: 800 }
        );
        const data = (await res.json()) as { workspaces: WorkspaceRecord[] };

        if (cancelled) return;

        applyWorkspaceData(data.workspaces, sessionUserId);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load workspaces.");
        setWorkspaces([]);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void fetchWorkspaces();

    return () => {
      cancelled = true;
    };
  }, [sessionUserId, authLoading, shouldLoadWorkspaces, applyWorkspaceData]);

  const queryClient = useQueryClient();

  const setActiveWorkspaceId = useCallback((id: string | null) => {
    setActiveWorkspaceIdState(id);
    storeWorkspaceId(id);
    writeCachedWorkspaces(sessionUserId, workspaces, id);
    // Invalidate cached query data on workspace switch to avoid stale cross-workspace leakage
    queryClient.invalidateQueries();
  }, [sessionUserId, workspaces, queryClient]);

  const activeWorkspace = useMemo(() => {
    return workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  }, [workspaces, activeWorkspaceId]);

  const needsOnboarding = useMemo(() => {
    if (!shouldLoadWorkspaces) return false;
    if (authLoading || isLoading) return false;
    if (!sessionUserId) return false;
    return workspaces.length === 0;
  }, [authLoading, isLoading, sessionUserId, shouldLoadWorkspaces, workspaces.length]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspaces,
      activeWorkspace,
      isLoading,
      error,
      refresh,
      setActiveWorkspaceId,
      needsOnboarding,
    }),
    [activeWorkspace, error, isLoading, needsOnboarding, refresh, setActiveWorkspaceId, workspaces],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export const useOptionalWorkspace = () => useContext(WorkspaceContext);

export const useWorkspace = () => {
  const context = useContext(WorkspaceContext);

  if (!context) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider.");
  }

  return context;
};
