// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EvidenceGapPanel } from "@/components/Comparison/EvidenceGapPanel";
import type { ComparisonData } from "@/components/Comparison/types";

const usage = {
  canonicalPlan: "flow",
  usage: { followUp: { remaining: 3, limit: 3 } },
  monthly: { followUp: { remaining: 0, limit: 1 } },
};

vi.mock("@/lib/api", () => ({
  apiFetch: async () => ({ ok: true, json: async () => usage }),
  describeApiFailure: () => "",
}));
vi.mock("@/i18n", () => ({
  useT: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join("/")}` : key,
}));

const result = {
  entities: { a: { name: "React" }, b: { name: "Vue" } },
  categories: [{ name: "Speed", a: [], b: [] }],
  contradictions: [],
} as unknown as ComparisonData;

describe("evidence gap follow-up quota", () => {
  afterEach(cleanup);

  it("quotes Flow's monthly limit, not the daily one", async () => {
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <EvidenceGapPanel result={result} comparisonId="cmp-1" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(view.container.textContent).toContain("dw.gaps.subtitleWithQuota 0/1"));
  });
});
