import { describe, expect, it, vi } from "vitest";
import { entityImageCacheKey, imagesEnabled, maxImagesPerEntity, resolveEntityImages, type ResolveDeps } from "../index.js";
import type { ImageCandidate, ImageProvider } from "../types.js";
import { candidate } from "./helpers.js";

const provider = (name: string, results: ImageCandidate[] | (() => Promise<ImageCandidate[]>), kind: "open" | "stock" = "open", configured = true): ImageProvider => ({
  name,
  kind,
  isConfigured: () => configured,
  search: typeof results === "function" ? results : async () => results,
});

const baseDeps = (overrides: Partial<ResolveDeps> = {}): Partial<ResolveDeps> => ({
  cacheGet: async () => null,
  cacheSet: vi.fn(async () => undefined),
  budget: async () => ({ allowed: true }),
  probe: async () => ({ ok: true, width: 1000, height: 800 }),
  generate: async () => '{"picks":[{"id":0,"role":"product"}]}',
  env: (name) => (name === "DEEPSEEK_API_KEY" ? "set" : undefined),
  now: () => new Date("2026-12-09T00:00:00Z"),
  providers: [provider("Commons", [candidate()])],
  ...overrides,
});

const input = { entities: [{ name: "iPhone 16" }, { name: "Pixel 9" }] };

describe("resolveEntityImages", () => {
  it("returns ordered images with attribution, licence and alt text per entity", async () => {
    const [a, b] = await resolveEntityImages(input, baseDeps());
    expect(a[0]).toMatchObject({ role: "product", alt: "iPhone 16 product photo", source: "Wikimedia Commons", license: "CC BY-SA 4.0", fetchedAt: "2026-12-09T00:00:00.000Z" });
    expect(b[0].alt).toBe("Pixel 9 product photo");
  });

  it("returns several images when extras are specific and informative", async () => {
    const hero = candidate({ origin: "wikipedia", exactTitle: true, url: "https://t.example/hero.jpg" });
    const pcb = candidate({ role: "internals", title: "IPhone 16 PCB.jpg", url: "https://t.example/pcb.jpg" });
    const [a] = await resolveEntityImages({ entities: [{ name: "iPhone 16" }] }, baseDeps({ providers: [provider("Wikipedia", [hero, pcb])] }));
    expect(a.map((image) => image.role)).toEqual(["product", "internals"]);
  });

  it("serves a cache hit without any provider, model or probe call", async () => {
    const cached = { images: [{ url: "https://t.example/c.jpg", role: "product", alt: "c", source: "Wikipedia", sourceUrl: "https://t.example", fetchedAt: "x" }] };
    const search = vi.fn(async () => [candidate()]);
    const generate = vi.fn(async () => "{}");
    const [a] = await resolveEntityImages({ entities: [{ name: "iPhone 16" }] }, baseDeps({ cacheGet: async () => cached, providers: [provider("P", search)], generate }));
    expect(a).toHaveLength(1);
    expect(search).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("caches final choices, including none, under a normalised key", async () => {
    const cacheSet = vi.fn(async () => undefined);
    await resolveEntityImages({ entities: [{ name: "  iPhone 16 " }] }, baseDeps({ cacheSet }));
    expect(cacheSet).toHaveBeenCalledWith(entityImageCacheKey({ name: "iphone 16" }, 4), expect.objectContaining({ images: expect.any(Array) }), 7 * 24 * 3600);
    const none = vi.fn(async () => undefined);
    await resolveEntityImages({ entities: [{ name: "Zxqv" }] }, baseDeps({ cacheSet: none, providers: [provider("P", [])] }));
    expect(none).toHaveBeenCalledWith(expect.any(String), { images: [] }, 24 * 3600);
  });

  it("falls back to no image when the model says none", async () => {
    const [a] = await resolveEntityImages({ entities: [{ name: "Obscure thing" }] }, baseDeps({ generate: async () => '{"picks":[]}' }));
    expect(a).toEqual([]);
  });

  it("makes no outbound calls when the kill switch is off", async () => {
    const search = vi.fn(async () => [candidate()]);
    const result = await resolveEntityImages(input, baseDeps({ providers: [provider("P", search)], env: (name) => (name === "ENTITY_IMAGES_ENABLED" ? "false" : undefined) }));
    expect(result).toEqual([[], []]);
    expect(search).not.toHaveBeenCalled();
  });

  it("skips providers when the provider budget is exhausted and still returns safely", async () => {
    const search = vi.fn(async () => [candidate()]);
    const result = await resolveEntityImages(input, baseDeps({ providers: [provider("P", search)], budget: async () => ({ allowed: false }) }));
    expect(result).toEqual([[], []]);
    expect(search).not.toHaveBeenCalled();
  });

  it("skips the model when its daily cap is exhausted", async () => {
    const generate = vi.fn(async () => '{"picks":[{"id":0,"role":"product"}]}');
    const budget = async (name: string) => ({ allowed: name !== "entity_image_model" });
    const result = await resolveEntityImages(input, baseDeps({ generate, budget }));
    expect(result).toEqual([[], []]);
    expect(generate).not.toHaveBeenCalled();
  });

  it("limits the model to two calls per comparison", async () => {
    const generate = vi.fn(async () => '{"picks":[]}');
    await resolveEntityImages({ entities: [{ name: "A one" }, { name: "B two" }, { name: "C three" }] }, baseDeps({ generate }));
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("never throws when providers, cache or probe blow up", async () => {
    const boom = async () => {
      throw new Error("boom");
    };
    const result = await resolveEntityImages(input, baseDeps({ providers: [provider("P", boom)], cacheGet: boom, cacheSet: boom, probe: boom, budget: boom as never }));
    expect(result).toEqual([[], []]);
    const probeFail = await resolveEntityImages(input, baseDeps({ providers: [provider("P", [candidate({ verified: false })])], probe: boom }));
    expect(probeFail).toEqual([[], []]);
  });

  it("drops candidates that fail validation", async () => {
    const bad = candidate({ url: "http://t.example/a.jpg" });
    const unprobed = candidate({ url: "https://t.example/b.jpg", verified: false, title: "IPhone 16 PCB.jpg", role: "internals" });
    const probe = vi.fn(async () => ({ ok: false as const, reason: "content_type" }));
    const result = await resolveEntityImages({ entities: [{ name: "iPhone 16" }] }, baseDeps({ providers: [provider("P", [bad, unprobed])], probe, generate: async () => '{"picks":[{"id":0,"role":"product"},{"id":1,"role":"screenshot"}]}' }));
    expect(result).toEqual([[]]);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("probes provider-attested candidates too, rejecting untrusted responses", async () => {
    const probe = vi.fn(async () => ({ ok: false as const, reason: "too_large" }));
    const result = await resolveEntityImages({ entities: [{ name: "iPhone 16" }] }, baseDeps({ probe }));
    expect(result).toEqual([[]]);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("consults stock providers only for generic subjects and only when configured", async () => {
    const stock = vi.fn(async () => [candidate({ origin: "stock", role: "place", source: "Pexels" })]);
    await resolveEntityImages({ entities: [{ name: "iPhone 16", type: "smartphone" }] }, baseDeps({ providers: [provider("Pexels", stock, "stock")] }));
    expect(stock).not.toHaveBeenCalled();
    await resolveEntityImages({ entities: [{ name: "Portugal", type: "country" }] }, baseDeps({ providers: [provider("Pexels", stock, "stock", false)] }));
    expect(stock).not.toHaveBeenCalled();
    await resolveEntityImages({ entities: [{ name: "Portugal", type: "country" }] }, baseDeps({ providers: [provider("Pexels", stock, "stock")] }));
    expect(stock).toHaveBeenCalledTimes(1);
  });

  it("restricts JSON fetches to fixed provider hosts", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}"));
    const probing: ImageProvider = {
      name: "Probe",
      kind: "open",
      isConfigured: () => true,
      search: async (_entity, ctx) => {
        expect(await ctx.fetchJson("https://evil.example/x")).toBeNull();
        expect(await ctx.fetchJson("http://169.254.169.254/")).toBeNull();
        await ctx.fetchJson("https://en.wikipedia.org/w/api.php");
        return [];
      },
    };
    await resolveEntityImages({ entities: [{ name: "x" }] }, baseDeps({ providers: [probing], fetchImpl: fetchImpl as unknown as typeof fetch }));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("configuration", () => {
  it("parses kill switch and clamps the maximum", () => {
    expect(imagesEnabled(() => undefined)).toBe(true);
    expect(imagesEnabled(() => "false")).toBe(false);
    expect(imagesEnabled(() => "0")).toBe(false);
    expect(maxImagesPerEntity(() => undefined)).toBe(4);
    expect(maxImagesPerEntity(() => "99")).toBe(6);
    expect(maxImagesPerEntity(() => "abc")).toBe(4);
  });
});
