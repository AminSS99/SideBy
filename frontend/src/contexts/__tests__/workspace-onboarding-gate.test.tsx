// @vitest-environment jsdom
/**
 * "Failed to load" and "not loaded yet" must never read as "new user".
 * Regression for the December 2026 outage: with the database refusing every
 * query, people with existing workspaces were sent to onboarding.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  session: { userId: "user_1" } as { userId: string } | null,
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: mocks.apiFetch,
}));
vi.mock("@/config/env", () => ({ buildApiUrl: (path: string) => path, envConfig: {} }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: mocks.session, isLoading: false }),
}));

import { ApiError } from "@/lib/api";
import { useWorkspace, WorkspaceProvider } from "../WorkspaceContext";

const CACHE_KEY = "sideby.workspace.cache";
const workspace = { id: "ws_1", name: "Existing team", slug: "existing", ownerId: "user_1", ownerType: "user", plan: "free" };
const ok = (workspaces: unknown[]) => ({ ok: true, json: async () => ({ workspaces }) });

const seen: boolean[] = [];
let latest: ReturnType<typeof useWorkspace>;
let go: ReturnType<typeof useNavigate>;

function Probe() {
  latest = useWorkspace();
  go = useNavigate();
  seen.push(latest.needsOnboarding);
  return <p>{latest.activeWorkspace?.name ?? "none"}</p>;
}

const mount = (path = "/app") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <WorkspaceProvider>
          <Probe />
        </WorkspaceProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  seen.length = 0;
  mocks.apiFetch.mockReset();
  mocks.session = { userId: "user_1" };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("needsOnboarding", () => {
  it("stays false when the server cannot answer", async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError("down", 500));
    mount();
    await waitFor(() => expect(latest.error).not.toBeNull());
    expect(seen).not.toContain(true);
  });

  it("never flips true between opening /app and the first answer", async () => {
    mocks.apiFetch.mockResolvedValue(ok([workspace]));
    mount("/pricing");
    await act(async () => go("/app"));
    await waitFor(() => screen.getByText("Existing team"));
    expect(seen).not.toContain(true);
  });

  it("is true once the server confirms there is no workspace", async () => {
    mocks.apiFetch.mockResolvedValue(ok([]));
    mount();
    await waitFor(() => expect(latest.needsOnboarding).toBe(true));
  });

  it("keeps the last known workspace when loading fails, however old the cache is", async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ userId: "user_1", workspaces: [workspace], activeWorkspaceId: "ws_1", timestamp: 1 }));
    mocks.apiFetch.mockRejectedValue(new ApiError("bad gateway", 502));
    mount();
    await waitFor(() => screen.getByText("Existing team"));
    expect(seen).not.toContain(true);
  });
});
