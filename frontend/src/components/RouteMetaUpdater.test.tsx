// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { RouteMetaUpdater } from "./RouteMetaUpdater";
import { usePageTitle } from "../hooks/usePageTitle";
import { publicPages } from "../lib/public-page-seo";

afterEach(() => { cleanup(); document.head.innerHTML = ""; });

function PageTitle() { usePageTitle("A competing page title"); return null; }

describe("public page indexing metadata", () => {
  it.each(Object.keys(publicPages))("keeps %s indexable with its own canonical", (route) => {
    window.history.replaceState({}, "", route);
    render(<MemoryRouter initialEntries={[route]}><RouteMetaUpdater /><PageTitle /></MemoryRouter>);
    expect(document.title).toBe(publicPages[route].title);
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toContain("index,follow");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`https://sideby.ink${route}`);
  });
  it("normalizes trailing slashes", () => {
    render(<MemoryRouter initialEntries={["/ios/"]}><RouteMetaUpdater /></MemoryRouter>);
    expect(document.title).toBe(publicPages["/ios"].title);
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://sideby.ink/ios");
  });
  it("excludes private screens", () => {
    render(<MemoryRouter initialEntries={["/app/settings"]}><RouteMetaUpdater /></MemoryRouter>);
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toContain("noindex");
  });
});
