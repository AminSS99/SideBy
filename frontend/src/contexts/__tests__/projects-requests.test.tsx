// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";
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
        <Link to="/about">leave</Link>
        <Link to="/app/projects">return</Link>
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

  it("asks again on return after a failed load", async () => {
    apiFetch.mockRejectedValueOnce(new Error("offline"));
    at("/app/projects");
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));

    fireEvent.click(screen.getByText("leave"));
    fireEvent.click(screen.getByText("return"));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
  });
});
