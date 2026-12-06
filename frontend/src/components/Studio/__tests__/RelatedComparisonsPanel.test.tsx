// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RelatedComparisonsPanel } from "../RelatedComparisonsPanel";
import { studioKeys } from "@/lib/studioApi";

vi.mock("@/lib/studioApi", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/studioApi")>(),
  apiJson: vi.fn(() => new Promise(() => {})),
}));
afterEach(cleanup);
const viewed = { entities: { a: { name: "Bakı" }, b: { name: "Tbilisi" } }, taxonomy: { category: "place" } };

it("shows relevant prompts while saved comparison lookup is still pending", () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><RelatedComparisonsPanel comparisonId="report" result={viewed} /></MemoryRouter></QueryClientProvider>);
  expect(screen.getAllByRole("link", { name: /Review comparison/ })).toHaveLength(2);
  expect(screen.getAllByText("Bakı vs Tbilisi")).toHaveLength(2);
});

it("derives prompts from the viewed report instead of a cached newer report", () => {
  const client = new QueryClient();
  client.setQueryData(studioKeys.related("report"), { mine: [], public: [], suggestions: [{ id: "newer", entities: { a: "Private current result", b: "Other" }, focus: "transport", relationType: "scope_refinement", evidence: [], query: "Different prompt" }] });
  render(<QueryClientProvider client={client}><MemoryRouter><RelatedComparisonsPanel comparisonId="report" result={viewed} /></MemoryRouter></QueryClientProvider>);
  expect(screen.getAllByText("Bakı vs Tbilisi")).toHaveLength(2);
  expect(screen.queryByText(/Private current result/)).toBeNull();
});
