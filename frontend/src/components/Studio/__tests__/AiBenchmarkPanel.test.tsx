// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nProvider, loadLanguage } from "@/i18n";
import { AiBenchmarkPanel } from "../AiBenchmarkPanel";
import { getComparisonBenchmarks } from "@/lib/ai-benchmarks";
import { benchmarkTestNames, benchmarkTestProvider, benchmarkTestRows, benchmarkTestSnapshot } from "@/lib/__tests__/benchmark-fixtures";

beforeAll(async () => {
  await Promise.all([loadLanguage("az"), loadLanguage("ru")]);
});

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
afterEach(() => { cleanup(); localStorage.clear(); });
const renderPanel = (benchmarks = benchmarkTestSnapshot) => render(<QueryClientProvider client={new QueryClient()}><AiBenchmarkPanel historical result={{ entities: benchmarkTestNames, taxonomy: { category: "ai_tool" }, benchmarks }} /></QueryClientProvider>);

describe("AI benchmark panel", () => {
  it("switches between raw units, respects lower-is-better and retains a measured zero", () => {
    renderPanel();
    expect(screen.getByRole("figure").getAttribute("aria-label")).toContain("72 %");
    const select = screen.getByRole("combobox");
    const option = [...select.querySelectorAll("option")].find(item => item.textContent?.includes("Test latency"))!;
    fireEvent.change(select, { target: { value: option.value } });
    expect(screen.getByRole("figure").getAttribute("aria-label")).toContain("0 seconds");
    expect(screen.getByText("Lower is better")).toBeTruthy();
    expect(screen.getByText("Claude Sonnet 4.5 leads on this metric")).toBeTruthy();
  });

  it("shows all measurements and their source scope in an accessible table", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /All measurements/ }));
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(5);
    expect(screen.getAllByText("Test version: test-v1")).toHaveLength(4);
    expect(screen.getAllByText(/Source updated Dec 2, 2026/)).toHaveLength(4);
    expect(screen.getAllByRole("link").some(link => link.getAttribute("href") === "https://www.vals.ai/benchmarks/vals_index")).toBe(true);
  });

  it("never draws a pair when one model is missing", () => {
    renderPanel(getComparisonBenchmarks({ entities: benchmarkTestNames }, [benchmarkTestProvider([benchmarkTestRows[0]])]));
    expect(screen.queryByRole("figure")).toBeNull();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByText(/do not share the same test scope/)).toBeTruthy();
  });

  it("does not turn missing data into zero scores", () => {
    renderPanel(getComparisonBenchmarks({ entities: benchmarkTestNames }));
    expect(screen.getByText(/No matching measurements/)).toBeTruthy();
    expect(screen.queryByRole("figure")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("localizes provider reasons, units, and UTC dates in Azerbaijani and Russian", () => {
    localStorage.setItem("sideby.lang", "az");
    const withAaMissing = {
      ...benchmarkTestSnapshot,
      providers: [
        { provider: "artificial-analysis" as const, status: "unavailable" as const, reason: "Artificial Analysis credentials are not configured. View the official source for published results.", sourceUrl: "https://artificialanalysis.ai/leaderboards/models", fetchedAt: null, sourceLinks: [] },
        benchmarkTestSnapshot.providers[1],
        benchmarkTestSnapshot.providers[2],
      ],
    };
    const { unmount } = render(
      <I18nProvider>
        <QueryClientProvider client={new QueryClient()}>
          <AiBenchmarkPanel historical result={{ entities: benchmarkTestNames, taxonomy: { category: "ai_tool" }, benchmarks: withAaMissing }} />
        </QueryClientProvider>
      </I18nProvider>,
    );
    expect(screen.getByText(/Artificial Analysis API açarı konfiqurasiya edilməyib/)).toBeTruthy();
    expect(screen.getAllByText(/2 dek 2026/).length).toBeGreaterThanOrEqual(2);
    unmount();

    localStorage.setItem("sideby.lang", "ru");
    render(
      <I18nProvider>
        <QueryClientProvider client={new QueryClient()}>
          <AiBenchmarkPanel historical result={{ entities: benchmarkTestNames, taxonomy: { category: "ai_tool" }, benchmarks: withAaMissing }} />
        </QueryClientProvider>
      </I18nProvider>,
    );
    expect(screen.getByText(/Ключ Artificial Analysis не настроен/)).toBeTruthy();
  });
});
