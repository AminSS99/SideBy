import { describe, expect, it } from "vitest";
import { isSafeAppPath, parseDiscovery } from "./discoveries";

const entity = (name: string, extra: Record<string, unknown> = {}) => ({ name, mark: "PX", hex: "#3b82f6", imageUrl: null, logoUrl: null, ...extra });
const valid = {
  id: "6f1f3f0c-1c3e-4a52-9d52-0a8f4c6f9a11",
  kind: "close_call",
  title: "Pixel 9 vs Galaxy S25 is a close call",
  body: "Scores differ by only 1.8%.",
  cta: "Take a second look",
  url: "/app/comparisons/abc",
  visual: { a: entity("Pixel 9"), b: entity("Galaxy S25") },
  createdAt: "2026-12-11T08:00:00.000Z",
  expiresAt: "2026-12-14T08:00:00.000Z",
};

describe("parseDiscovery", () => {
  it("accepts a well-formed discovery", () => {
    expect(parseDiscovery(valid)?.title).toBe(valid.title);
  });

  it("drops non-https image and logo URLs", () => {
    const parsed = parseDiscovery({ ...valid, visual: { a: entity("A", { imageUrl: "http://x.test/a.png", logoUrl: "javascript:alert(1)" }), b: entity("B", { imageUrl: "https://x.test/b.png" }) } });
    expect(parsed?.visual.a.imageUrl).toBeNull();
    expect(parsed?.visual.a.logoUrl).toBeNull();
    expect(parsed?.visual.b.imageUrl).toBe("https://x.test/b.png");
  });

  it("rejects unknown kinds, missing entities and unsafe links", () => {
    expect(parseDiscovery({ ...valid, kind: "mystery" })).toBeNull();
    expect(parseDiscovery({ ...valid, visual: { a: entity("A") } })).toBeNull();
    expect(parseDiscovery({ ...valid, url: "https://evil.test/" })).toBeNull();
    expect(parseDiscovery({ ...valid, url: "//evil.test/" })).toBeNull();
    expect(parseDiscovery(null)).toBeNull();
  });
});

describe("isSafeAppPath", () => {
  it("allows only same-origin paths", () => {
    expect(isSafeAppPath("/app/comparisons?q=a%20vs%20b")).toBe(true);
    expect(isSafeAppPath("/compare/x-vs-y")).toBe(true);
    for (const bad of ["https://a.test", "//a.test", "javascript:1", "app/x", "/\\evil.test", 5, null]) expect(isSafeAppPath(bad)).toBe(false);
  });
});
