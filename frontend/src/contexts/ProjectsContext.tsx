/* eslint-disable react-refresh/only-export-components -- provider and hook form one public projects module. */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/contexts/AuthContext";
import { needsWorkspaceData } from "@/lib/app-routes";
import { useLocation } from "react-router-dom";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";

const ACTIVE_PROJECT_KEY = "sideby.activeProjectId";

export interface ProjectRecord {
  id: string;
  workspaceId: string;
  createdBy: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CreateProjectValues {
  name: string;
  description?: string;
}

interface ProjectsContextValue {
  projects: ProjectRecord[];
  activeProject: ProjectRecord | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createProject: (values: CreateProjectValues) => Promise<ProjectRecord>;
  setActiveProjectId: (projectId: string | null) => void;
}

const ProjectsContext = createContext<ProjectsContextValue | undefined>(undefined);

function readStoredProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

function storeProjectId(id: string | null) {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_PROJECT_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_PROJECT_KEY);
    }
  } catch {
    // Storage might be unavailable
  }
}

export const ProjectsProvider = ({ children }: { children: React.ReactNode }) => {
  const { session, isLoading: authLoading } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const onAppRoute = needsWorkspaceData(useLocation().pathname);
  // What the list was last loaded for, so returning to the app does not reload it.
  const loadedForRef = useRef<string | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(readStoredProjectId);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setActiveProjectId = useCallback((projectId: string | null) => {
    setActiveProjectIdState(projectId);
    storeProjectId(projectId);
  }, []);

  const activeWorkspaceId = activeWorkspace?.id ?? null;
  const refreshAbortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    refreshAbortRef.current?.abort();
    if (!session || !activeWorkspaceId) {
      setProjects([]);
      setActiveProjectIdState(null);
      storeProjectId(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    refreshAbortRef.current = controller;

    try {
      setIsLoading(true);
      setError(null);

      const res = await apiFetch(
        buildApiUrl(`/api/projects?workspaceId=${encodeURIComponent(activeWorkspaceId)}`),
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      const data = (await res.json()) as { projects: ProjectRecord[] };
      if (controller.signal.aborted) return;
      setProjects(data.projects);

      // Validate stored active project ID against fetched projects
      const storedId = readStoredProjectId();
      const validStored = data.projects.find((p) => p.id === storedId);
      if (validStored) {
        setActiveProjectIdState(storedId);
      } else if (data.projects.length > 0) {
        // Auto-select first project if none stored or stored no longer valid
        setActiveProjectIdState(data.projects[0].id);
        storeProjectId(data.projects[0].id);
      } else {
        setActiveProjectIdState(null);
        storeProjectId(null);
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) return;
      // A failed load is not a load: returning to the app must ask again.
      loadedForRef.current = null;
      setError(err instanceof Error ? err.message : "Failed to load projects.");
      setProjects([]);
      setActiveProjectIdState(null);
      storeProjectId(null);
    } finally {
      if (refreshAbortRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, [activeWorkspaceId, session]);

  const createProject = useCallback(async ({ name, description }: CreateProjectValues) => {
    if (!activeWorkspace) {
      throw new Error("You need an active workspace before creating a project.");
    }

    const res = await apiFetch(buildApiUrl("/api/projects"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        name,
        description,
      }),
    });

    const data = (await res.json()) as { project: ProjectRecord };
    setProjects((current) => [data.project, ...current]);
    setActiveProjectIdState(data.project.id);
    storeProjectId(data.project.id);
    setError(null);

    return data.project;
  }, [activeWorkspace]);

  useEffect(() => {
    if (authLoading) {
      return;
    }

    const loadKey = session ? `${session.userId}:${activeWorkspace?.id ?? ""}` : null;
    // Public pages never read projects. Signing out still clears them.
    if (loadKey && (!onAppRoute || loadedForRef.current === loadKey)) return;
    loadedForRef.current = activeWorkspace ? loadKey : null;

    void refresh();
  }, [activeWorkspace, authLoading, onAppRoute, refresh, session]);

  const activeProject = useMemo(
    () => projects.find((project) => project.id === activeProjectId) ?? null,
    [projects, activeProjectId],
  );

  const value = useMemo<ProjectsContextValue>(
    () => ({
      projects,
      activeProject,
      isLoading,
      error,
      refresh,
      createProject,
      setActiveProjectId,
    }),
    [activeProject, createProject, error, isLoading, projects, refresh, setActiveProjectId],
  );

  return (
    <ProjectsContext.Provider value={value}>{children}</ProjectsContext.Provider>
  );
};

export const useProjects = () => {
  const context = useContext(ProjectsContext);

  if (!context) {
    throw new Error("useProjects must be used within a ProjectsProvider.");
  }

  return context;
};
