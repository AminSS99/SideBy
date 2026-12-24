/* eslint-disable react-refresh/only-export-components -- provider and hook form one public workspace module. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError, apiFetch } from "@/lib/api";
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

/** Why workspaces could not be loaded. Drives the words and the way out. */
export type WorkspaceFailure = "offline" | "signed-out" | "service";

/**
 * What the server's last answer says about this person:
 * - loading: no answer yet
 * - ready: workspaces are known (from the server, or last known from this device)
 * - empty: the server confirmed there are none, so this is a new user
 * - unavailable: the server could not answer. Says nothing about the account.
 */
export type WorkspaceStatus = "loading" | "ready" | "empty" | "unavailable";

interface WorkspaceContextValue {
  workspaces: WorkspaceRecord[];
  activeWorkspace: WorkspaceRecord | null;
  isLoading: boolean;
  error: string | null;
  status: WorkspaceStatus;
  /** Set while the latest load failed, including when last known workspaces are shown. */
  failure: WorkspaceFailure | null;
  /** When the next automatic check runs (epoch ms), or null when none is planned. */
  retryAt: number | null;
  /** Resolves with the fresh list, or null when the server could not answer. */
  refresh: () => Promise<WorkspaceRecord[] | null>;
  /** Record a workspace the server just returned, without needing another read. */
  adoptWorkspace: (workspace: WorkspaceRecord) => void;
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

/**
 * Workspaces remembered on this device for this user. A fresh copy skips the
 * loading state. An older one (`allowStale`) is used only when the server
 * cannot answer, so an outage never makes an existing account look new.
 */
function readCachedWorkspaces(userId: string | null, allowStale = false): WorkspaceRecord[] | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(WORKSPACE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWorkspaces>;
    if (typeof parsed.userId !== "string" || parsed.userId !== userId) {
      localStorage.removeItem(WORKSPACE_CACHE_KEY);
      return null;
    }
    if (!allowStale && (!parsed.timestamp || Date.now() - parsed.timestamp > WORKSPACE_CACHE_TTL_MS)) {
      return null;
    }
    return Array.isArray(parsed.workspaces) && parsed.workspaces.length > 0 ? parsed.workspaces : null;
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

/** The server says its database is refusing queries, so every other screen would fail too. */
const DATABASE_UNAVAILABLE = "DATABASE_UNAVAILABLE";
const RETRY_BASE_MS = 15_000;
const RETRY_MAX_MS = 120_000;

function classifyFailure(error: unknown): WorkspaceFailure {
  if (error instanceof ApiError && error.status === 401) return "signed-out";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  return "service";
}

type Settled =
  | { userId: string; outcome: "confirmed" }
  | { userId: string; outcome: "failed"; failure: WorkspaceFailure; blocking: boolean; attempt: number };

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
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The last answer, tied to the user it was about. Until one exists for the
  // current user nothing may be concluded, least of all that they are new.
  const [settled, setSettled] = useState<Settled | null>(null);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const requestRef = useRef(0);
  const prevUserIdRef = useRef<string | null>(sessionUserId);

  useEffect(() => {
    if (prevUserIdRef.current === sessionUserId) return;
    prevUserIdRef.current = sessionUserId;
    requestRef.current += 1;
    setSettled(null);
    setError(null);
    setRetryAt(null);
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

  const load = useCallback(
    async (retries: number): Promise<WorkspaceRecord[] | null> => {
      if (!sessionUserId) return null;
      const request = ++requestRef.current;
      setIsFetching(true);
      setRetryAt(null);

      try {
        const res = await apiFetch(buildApiUrl("/api/workspaces"), {}, { retries, retryDelay: 800 });
        const data = (await res.json()) as { workspaces: WorkspaceRecord[] };
        if (!Array.isArray(data?.workspaces)) throw new Error("Unexpected workspace response.");
        if (request !== requestRef.current) return null;
        setError(null);
        setSettled({ userId: sessionUserId, outcome: "confirmed" });
        applyWorkspaceData(data.workspaces, sessionUserId);
        return data.workspaces;
      } catch (err) {
        if (request !== requestRef.current) return null;
        setError(err instanceof Error ? err.message : "Failed to load workspaces.");
        const lastKnown = readCachedWorkspaces(sessionUserId, true);
        if (lastKnown) {
          setWorkspaces((current) => (current.length > 0 ? current : lastKnown));
          setActiveWorkspaceIdState((current) =>
            current && lastKnown.some((item) => item.id === current)
              ? current
              : (lastKnown.find((item) => item.id === readStoredWorkspaceId()) ?? lastKnown[0]).id,
          );
        }
        setSettled((previous) => {
          // A confirmed answer outlives a later failed refresh: the person keeps
          // the page they are working on.
          if (previous?.userId === sessionUserId && previous.outcome === "confirmed") return previous;
          return {
            userId: sessionUserId,
            outcome: "failed",
            failure: classifyFailure(err),
            blocking: err instanceof ApiError && err.code === DATABASE_UNAVAILABLE,
            attempt: previous?.userId === sessionUserId && previous.outcome === "failed" ? previous.attempt + 1 : 1,
          };
        });
        return null;
      } finally {
        if (request === requestRef.current) setIsFetching(false);
      }
    },
    [sessionUserId, applyWorkspaceData],
  );

  // One attempt only: the button that calls this shows its own result.
  const refresh = useCallback(() => load(0), [load]);

  const adoptWorkspace = useCallback(
    (workspace: WorkspaceRecord) => {
      if (!sessionUserId) return;
      // Any read still in flight started before this workspace existed.
      requestRef.current += 1;
      setIsFetching(false);
      setError(null);
      setRetryAt(null);
      setSettled({ userId: sessionUserId, outcome: "confirmed" });
      storeWorkspaceId(workspace.id);
      applyWorkspaceData([...workspaces.filter((item) => item.id !== workspace.id), workspace], sessionUserId);
    },
    [sessionUserId, applyWorkspaceData, workspaces],
  );

  useEffect(() => {
    if (authLoading) return;
    if (!sessionUserId) {
      setWorkspaces([]);
      clearCachedWorkspaces();
      return;
    }
    // Workspace data is only needed by authenticated app/onboarding routes.
    if (!shouldLoadWorkspaces) return;

    void load(3);
    return () => {
      requestRef.current += 1;
      setIsFetching(false);
    };
  }, [sessionUserId, authLoading, shouldLoadWorkspaces, load]);

  const failed = settled?.userId === sessionUserId && settled?.outcome === "failed" ? settled : null;

  // Keep checking after a failure, less often each time, and right away when
  // the connection or the tab comes back. Signing in again is the person's move.
  useEffect(() => {
    if (!failed || failed.failure === "signed-out" || isFetching || !shouldLoadWorkspaces) return;
    const wait = Math.min(RETRY_BASE_MS * 2 ** (failed.attempt - 1), RETRY_MAX_MS);
    const due = Date.now() + wait;
    setRetryAt(due);
    const check = () => {
      if (document.visibilityState !== "hidden") void load(0);
    };
    const onVisible = () => {
      if (Date.now() >= due) check();
    };
    const timer = window.setTimeout(check, wait);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [failed, isFetching, shouldLoadWorkspaces, load]);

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

  const confirmed = settled?.userId === sessionUserId && settled?.outcome === "confirmed";
  const status: WorkspaceStatus = failed?.blocking
    ? "unavailable"
    : workspaces.length > 0
      ? "ready"
      : confirmed
        ? "empty"
        : failed
          ? "unavailable"
          : "loading";
  const failure = failed?.failure ?? null;

  const waitingForAnswer = Boolean(sessionUserId) && shouldLoadWorkspaces && status === "loading";
  const isLoading = authLoading || isFetching || waitingForAnswer;

  // Only the server's own "you have none" makes someone a new user.
  const needsOnboarding =
    shouldLoadWorkspaces && !authLoading && !isFetching && Boolean(sessionUserId) && status === "empty";

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspaces,
      activeWorkspace,
      isLoading,
      error,
      status,
      failure,
      retryAt,
      refresh,
      adoptWorkspace,
      setActiveWorkspaceId,
      needsOnboarding,
    }),
    [activeWorkspace, adoptWorkspace, error, failure, isLoading, needsOnboarding, refresh, retryAt, setActiveWorkspaceId, status, workspaces],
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
