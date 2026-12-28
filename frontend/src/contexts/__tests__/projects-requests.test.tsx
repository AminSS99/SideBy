// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectsProvider } from "@/contexts/ProjectsContext";

const apiFetch = vi.fn();
const session = { userId: "user_1" };
const workspace = { activeWorkspace: { id: "ws_1" } };

vi.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session, isLoading: false }) }));
vi.mock("@/contexts/WorkspaceContext", () => ({ useWorkspace: () => workspace }));

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ProjectsProvider>
        <p>page</p>
      </ProjectsProvider>
    </MemoryRouter>,
  );

describe("project requests", () => {
  beforeEach(() => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({ ok: true, json: async () => ({ projects: [] }) });
  });
  afterEach(cleanup);

  it("asks for nothing on a public page", async () => {
    at("/about");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("loads the workspace's projects in the app", async () => {
    at("/app/projects");
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
  });
});
