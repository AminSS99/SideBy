// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useSearchParams } from "react-router-dom";
import { ContextualSuggestions } from "../ContextualSuggestions";
import { deriveContextualSuggestions } from "@/lib/contextualSuggestions";
import { I18nProvider, loadLanguage } from "@/i18n";

beforeAll(async () => {
  await loadLanguage("az");
});

const suggestions = deriveContextualSuggestions({
  entities: { a: { name: "Bakı" }, b: { name: "Tbilisi" } }, taxonomy: { category: "place" },
});
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });
function ComposerDestination() {
  const [params] = useSearchParams();
  return <p>{params.get("q")}</p>;
}

describe("contextual suggestion cards", () => {
  it("opens the normal composer with the exact query and never creates a job on click", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<MemoryRouter initialEntries={["/"]}><Routes>
      <Route path="/" element={<ContextualSuggestions suggestions={suggestions} />} />
      <Route path="/app/comparisons" element={<ComposerDestination />} />
    </Routes></MemoryRouter>);
    fireEvent.click(screen.getAllByRole("link", { name: /Review comparison/ })[0]);
    expect(screen.getByText(suggestions[0].query)).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renders nothing when there is no safe suggestion", () => {
    const { container } = render(<MemoryRouter><ContextualSuggestions suggestions={[]} /></MemoryRouter>);
    expect(container.textContent).toBe("");
  });

  it("localizes the action and research angle while preserving original entity names", () => {
    localStorage.setItem("sideby.lang", "az");
    render(<I18nProvider><MemoryRouter><ContextualSuggestions suggestions={suggestions} /></MemoryRouter></I18nProvider>);
    expect(screen.getAllByText("Bakı vs Tbilisi")).toHaveLength(2);
    expect(screen.getByText("Nəqliyyat və gəliş")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /Müqayisəyə bax/ })).toHaveLength(2);
  });
});
