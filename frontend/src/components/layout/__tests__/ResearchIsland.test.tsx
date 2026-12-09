// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import React from "react";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));

import { ResearchIsland } from "../ResearchIsland";
import { RESEARCH_STARTED_EVENT } from "@/lib/background-research";

const item = (status: "running" | "completed" | "failed", progress = 40) => ({
  id: "cmp_1",
  query: "Supabase vs Firebase",
  status,
  progress,
  entityA: "Supabase",
  entityB: "Firebase",
});
const respond = (comparisons: unknown[]) =>
  apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ comparisons }) });

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("ResearchIsland", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiFetch.mockReset();
    // StatusIsland animates with motion; jsdom lacks matchMedia.
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("ignores runs that were already finished when the app loaded", async () => {
    respond([item("completed", 100)]);
    render(<MemoryRouter initialEntries={["/app"]}><ResearchIsland /></MemoryRouter>);
    await flush();
    expect(screen.queryByText("Research ready")).toBeNull();
    expect(screen.queryByText("Researching")).toBeNull();
  });

  it("tracks a run while it researches and offers Open when it completes", async () => {
    respond([item("running", 40)]);
    render(<MemoryRouter initialEntries={["/app"]}><ResearchIsland /></MemoryRouter>);
    await flush();
    expect(screen.getByText("Researching")).toBeTruthy();
    expect(screen.getAllByText(/Supabase vs Firebase/).length).toBeGreaterThan(0);

    respond([item("completed", 100)]);
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    await flush();
    expect(screen.getByText("Research ready")).toBeTruthy();
    expect(screen.getByText("Open")).toBeTruthy();
  });

  it("stays out of the way on the comparison's own page", async () => {
    respond([item("running")]);
    render(<MemoryRouter initialEntries={["/app/comparisons/cmp_1"]}><ResearchIsland /></MemoryRouter>);
    await flush();
    expect(screen.queryByText("Researching")).toBeNull();
  });

  it("stops polling when nothing is running and wakes on a started event", async () => {
    respond([]);
    render(<MemoryRouter initialEntries={["/app"]}><ResearchIsland /></MemoryRouter>);
    await flush();
    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);

    respond([item("running", 10)]);
    await act(async () => {
      window.dispatchEvent(new Event(RESEARCH_STARTED_EVENT));
    });
    await flush();
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Researching")).toBeTruthy();
  });
});

describe("ResearchIsland ordering", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiFetch.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("puts a finished run in front of runs still researching", async () => {
    const other = { ...item("running", 20), id: "cmp_2", entityA: "Cursor", entityB: "Windsurf" };
    respond([item("running", 40), other]);
    render(<MemoryRouter initialEntries={["/app"]}><ResearchIsland /></MemoryRouter>);
    await flush();
    respond([item("completed", 100), { ...other, progress: 60 }]);
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    await flush();
    // The closed pill names the front task in its accessible label.
    expect(screen.getByRole("button", { name: /Research ready, Supabase vs Firebase/ })).toBeTruthy();
  });
});
