// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { logoKey, normalizeLogoName, resolveLogo, type LogoDeps, type LogoIdentity } from "../logo-resolver.js";

/** A PNG header with the given size; only the header is ever read. */
const png = (width = 180, height = 180) => {
  const bytes = Buffer.alloc(64);
  bytes.set([0x89, 0x50, 0x4e, 0x47]);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
};

const acme: LogoIdentity = { kind: "software", name: "Acme", domain: "acme.dev" };

function deps(pages: Record<string, Response | (() => Response)>, over: Partial<LogoDeps> = {}): LogoDeps & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    identify: async () => acme,
    look: async () => "match",
    findDomain: async () => null,
    assertPublic: async () => undefined,
    fetchImpl: (async (input: RequestInfo | URL) => {
      const url = String(input);
      asked.push(url);
      const hit = Object.entries(pages).find(([part]) => url.includes(part))?.[1];
      return typeof hit === "function" ? hit() : hit?.clone() ?? new Response("no", { status: 404 });
    }) as typeof fetch,
    ...over,
  };
}

const noRecord = { "wbsearchentities": new Response(JSON.stringify({ search: [] })) };
const site = (title: string) => new Response(`<title>${title}</title><link rel="apple-touch-icon" href="/touch.png">`);

describe("logo resolver", () => {
  it("shows the site's own icon once the model has looked at it", async () => {
    const run = deps({ ...noRecord, "acme.dev/touch.png": () => new Response(png()), "https://acme.dev/": site("Acme") });
    await expect(resolveLogo("Acme", run)).resolves.toMatchObject({ source: "website", verifiedBy: "vision", type: "image/png" });
  });

  it("never shows an image the model rejects", async () => {
    const run = deps({ ...noRecord, ".png": () => new Response(png()), "s2/favicons": () => new Response(png()), "https://acme.dev/": site("Acme") }, { look: async () => "mismatch" });
    await expect(resolveLogo("Acme", run)).resolves.toBeNull();
  });

  it("without a model opinion, trusts only a source tied to the brand", async () => {
    const pages = { ...noRecord, ".png": () => new Response(png()), "s2/favicons": () => new Response(png()) };
    const unsure = { look: async () => null, identify: async () => ({ ...acme, domain: "unrelated.com" }) };
    await expect(resolveLogo("Acme", deps({ ...pages, "https://unrelated.com/": site("Something else") }, unsure))).resolves.toBeNull();
    await expect(resolveLogo("Acme", deps({ ...pages, "https://unrelated.com/": site("Acme — home") }, unsure))).resolves.toMatchObject({ verifiedBy: "source" });
  });

  it("asks a web search for the site when the model's guess leads nowhere", async () => {
    const findDomain = vi.fn(async () => "acme.io");
    const run = deps({ ...noRecord, "acme.io/apple-touch-icon.png": () => new Response(png()) }, { findDomain });
    await expect(resolveLogo("Acme", run, "Globex")).resolves.toMatchObject({ sourceUrl: "https://acme.io/apple-touch-icon.png" });
    expect(findDomain).toHaveBeenCalledWith("Acme", expect.anything(), "Globex");
  });

  it("takes the better-known record when two share a name and a website", async () => {
    const record = (file: string, links: number) => ({
      labels: { en: { value: "Acme" } },
      sitelinks: Object.fromEntries(Array.from({ length: links }, (_, i) => [`s${i}`, {}])),
      claims: { P856: [{ mainsnak: { datavalue: { value: "https://acme.dev" } } }], P154: [{ mainsnak: { datavalue: { value: file } } }] },
    });
    const run = deps({
      wbsearchentities: new Response(JSON.stringify({ search: [{ id: "Q1" }, { id: "Q2" }] })),
      "ids=Q1": new Response(JSON.stringify({ entities: { Q1: record("Side team.svg", 3) } })),
      "ids=Q2": new Response(JSON.stringify({ entities: { Q2: record("Club.svg", 90) } })),
      "Special:FilePath": () => new Response(png()),
    });
    await expect(resolveLogo("Acme", run)).resolves.toMatchObject({ source: "wikidata", sourceUrl: expect.stringContaining("Club.svg") });
  });

  it("prefers a square icon over a wide wordmark", async () => {
    const run = deps({ ...noRecord, "acme.dev/touch.png": () => new Response(png(600, 100)), "apple-touch-icon.png": () => new Response(png()), "https://acme.dev/": site("Acme") });
    await expect(resolveLogo("Acme", run)).resolves.toMatchObject({ sourceUrl: "https://acme.dev/apple-touch-icon.png" });
  });

  it("looks up nothing for a person or an everyday thing", async () => {
    for (const kind of ["person", "generic"] as const) {
      const run = deps({}, { identify: async () => ({ kind, name: "x", domain: null }) });
      await expect(resolveLogo("x", run)).resolves.toBeNull();
      expect(run.asked).toEqual([]);
    }
  });

  it("reuses a brand's saved logo without fetching", async () => {
    const saved = { type: "image/png" as const, data: "", source: "website" as const, sourceUrl: "https://acme.dev/a.png", verifiedBy: "vision" as const };
    const run = deps({}, { known: async () => saved });
    await expect(resolveLogo("Acme Pro", run)).resolves.toBe(saved);
    expect(run.asked).toEqual([]);
  });

  it("refuses redirects into private addresses and files that are not images", async () => {
    const run = deps(
      { ...noRecord, "https://acme.dev/": new Response(null, { status: 302, headers: { location: "https://internal.local/" } }), "apple-touch-icon.png": () => new Response("<svg/>"), "s2/favicons": () => new Response("<svg/>") },
      { assertPublic: async (url) => { if (url.includes("internal")) throw new Error("private"); } },
    );
    await expect(resolveLogo("Acme", run)).resolves.toBeNull();
    expect(run.asked.some((url) => url.includes("internal"))).toBe(false);
  });

  it("bounds names before they reach a model", () => {
    expect(normalizeLogoName("  Ne\u0000on  ")).toBe("Ne on");
    expect(normalizeLogoName("x".repeat(81))).toBeNull();
    expect(normalizeLogoName(["a"])).toBeNull();
    expect(logoKey("Neon")).toBe(logoKey("neon"));
  });
});
