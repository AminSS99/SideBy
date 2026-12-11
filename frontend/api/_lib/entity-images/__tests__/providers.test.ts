import { afterEach, describe, expect, it } from "vitest";
import { openverseProvider } from "../providers/openverse.js";
import { isOfficialPage, pageCandidates, pageImageUrl } from "../providers/page.js";
import { pexelsProvider, stockAllowedFor, unsplashProvider } from "../providers/stock.js";
import { commonsProvider, wikipediaProvider } from "../providers/wikimedia.js";
import { ctxFor, fileInfo } from "./helpers.js";

afterEach(() => {
  delete process.env.PEXELS_API_KEY;
  delete process.env.UNSPLASH_ACCESS_KEY;
});

describe("wikipedia provider", () => {
  it("returns no image when Wikipedia supplies no pageimage, without borrowing a Pro variant", async () => {
    const ctx = ctxFor({
      "generator=search": { query: { pages: [
        { title: "Pixel 9", index: 1, description: "2024 Android smartphones developed by Google" },
        { title: "Pixel 9 Pro Fold", index: 2, pageimage: "Google_Pixel_9_Pro_Fold.jpg" },
      ] } },
    });
    expect(await wikipediaProvider.search({ name: "Google Pixel 9", type: "smartphone" }, ctx)).toEqual([]);
    expect(ctx.calls).toHaveLength(1);
  });
  it("returns the lead image of the matching article with licence and attribution", async () => {
    const ctx = ctxFor({
      "generator=search": {
        query: { pages: [{ title: "IPhone 16", index: 1, description: "2024 smartphone by Apple", pageimage: "IPhone_16_black.jpg" }, { title: "IPhone", index: 2, pageimage: "x.jpg" }] },
      },
      "titles=": { query: { pages: [fileInfo("File:IPhone 16 black.jpg")] } },
    });
    const [hero] = await wikipediaProvider.search({ name: "iPhone 16" }, ctx);
    expect(hero.exactTitle).toBe(true);
    expect(hero.license).toBe("CC BY-SA 4.0");
    expect(hero.attribution).toBe("Jane Doe · CC BY-SA 4.0");
    expect(hero.url.startsWith("https://thumb.wikimedia.org/")).toBe(true);
    expect(hero.verified).toBe(true);
  });

  it("skips disambiguation pages, SVG lead images and articles for a different variant", async () => {
    const ctx = ctxFor({
      "generator=search": {
        query: {
          pages: [
            { title: "Pixel 9", index: 1, pageimage: "Pixel_9.svg" },
            { title: "Pixel 9 Pro Fold", index: 2, pageimage: "fold.jpg" },
            { title: "Stripe", index: 3, pageimage: "s.jpg", pageprops: { disambiguation: "" } },
          ],
        },
      },
    });
    expect(await wikipediaProvider.search({ name: "Pixel 9" }, ctx)).toEqual([]);
  });

  it("rejects files with a non-open licence or missing from Commons (fair-use uploads)", async () => {
    const ctx = ctxFor({
      "generator=search": { query: { pages: [{ title: "Real Madrid CF", index: 1, pageimage: "Crest.jpg" }] } },
      "titles=": { query: { pages: [fileInfo("File:Crest.jpg", {}, "Fair use")] } },
    });
    expect(await wikipediaProvider.search({ name: "Real Madrid" }, ctx)).toEqual([]);
  });

  it("matches a model number without the brand prefix, but not a bare brand word", async () => {
    const { titleMatchesEntity } = await import("../text.js");
    expect(titleMatchesEntity("Pixel 9 front.jpg", "Google Pixel 9")).toBe(true);
    expect(titleMatchesEntity("Google logo.jpg", "Google Pixel 9")).toBe(false);
    expect(titleMatchesEntity("Palacio Real Madrid.jpg", "Madrid Real")).toBe(true);
    expect(titleMatchesEntity("Madrid skyline.jpg", "Real Madrid")).toBe(false);
  });

  it("tolerates malformed API responses", async () => {
    expect(await wikipediaProvider.search({ name: "x" }, ctxFor({ "generator=search": { nope: true } }))).toEqual([]);
    expect(await wikipediaProvider.search({ name: "x" }, ctxFor({}))).toEqual([]);
  });
});

describe("commons provider", () => {
  it("keeps specific, licensed rasters and drops video frames, variants, SVG and low resolution", async () => {
    const ctx = ctxFor({
      "generator=search": {
        query: {
          pages: [
            fileInfo("File:About iPhone 16 Ultramarine.jpg"),
            { ...fileInfo("File:iPhone 16 Pro.jpg"), index: 2 },
            { ...fileInfo("File:iPhone 16 review (2160p 24fps VP9).png", {}, "CC BY 3.0", "image/png"), index: 3 },
            { ...fileInfo("File:iPhone 16 vector.svg", {}, "CC BY-SA 4.0", "image/svg+xml"), index: 4 },
            { ...fileInfo("File:iPhone 16 tiny.jpg", { width: 200, height: 150 }), index: 5 },
            { ...fileInfo("File:iPhone 16 front.jpg", {}, "All rights reserved"), index: 6 },
          ],
        },
      },
    });
    const found = await commonsProvider.search({ name: "iPhone 16" }, ctx);
    expect(found.map((item) => item.title)).toEqual(["About iPhone 16 Ultramarine.jpg"]);
  });

  it("adds an internals search for hardware and labels the role from the file name", async () => {
    const ctx = ctxFor({ "generator=search": { query: { pages: [fileInfo("File:GeForce RTX 4090 PCB.jpg")] } } });
    const found = await commonsProvider.search({ name: "GeForce RTX 4090", type: "GPU" }, ctx);
    expect(ctx.calls).toHaveLength(2);
    expect(decodeURIComponent(ctx.calls[1]).replace(/\+/g, " ")).toContain("PCB OR internals");
    expect(found).toHaveLength(1);
    expect(found[0].role).toBe("internals");
  });
});

describe("openverse provider", () => {
  const response = (overrides: Record<string, unknown> = {}) => ({
    results: [
      {
        title: "Eiffel Tower at dusk",
        thumbnail: "https://api.openverse.org/v1/images/1/thumb/",
        foreign_landing_url: "https://www.flickr.com/photos/1",
        creator: "Ann",
        license: "by",
        license_version: "2.0",
        width: 2000,
        height: 1500,
        ...overrides,
      },
    ],
  });

  it("parses results into attributed candidates", async () => {
    const [item] = await openverseProvider.search({ name: "Eiffel Tower" }, ctxFor({ "api.openverse.org": response() }));
    expect(item.license).toBe("CC BY 2.0");
    expect(item.attribution).toBe("Ann · CC BY 2.0");
    expect(item.verified).toBeUndefined();
  });

  it("drops mature, non-matching and tiny results", async () => {
    const ctx = (overrides: Record<string, unknown>) => ctxFor({ "api.openverse.org": response(overrides) });
    expect(await openverseProvider.search({ name: "Eiffel Tower" }, ctx({ mature: true }))).toEqual([]);
    expect(await openverseProvider.search({ name: "Eiffel Tower" }, ctx({ title: "Random cat" }))).toEqual([]);
    expect(await openverseProvider.search({ name: "Eiffel Tower" }, ctx({ width: 100, height: 100 }))).toEqual([]);
  });
});

describe("stock providers", () => {
  it("are unconfigured and silent without keys", async () => {
    expect(pexelsProvider.isConfigured()).toBe(false);
    expect(unsplashProvider.isConfigured()).toBe(false);
    const ctx = ctxFor({});
    expect(await pexelsProvider.search({ name: "Portugal" }, ctx)).toEqual([]);
    expect(await unsplashProvider.search({ name: "Portugal" }, ctx)).toEqual([]);
    expect(ctx.calls).toEqual([]);
  });

  it("parse Pexels with a header key (never in the URL) and required attribution", async () => {
    process.env.PEXELS_API_KEY = "test-key";
    const seen: Array<{ url: string; headers?: Record<string, string> }> = [];
    const ctx = ctxFor({});
    ctx.fetchJson = async (url, init) => {
      seen.push({ url, headers: init?.headers });
      return { photos: [{ url: "https://www.pexels.com/photo/1", width: 4000, height: 3000, photographer: "Sam", alt: "Lisbon street", src: { large: "https://images.pexels.com/p.jpg" } }] };
    };
    const [photo] = await pexelsProvider.search({ name: "Lisbon" }, ctx);
    expect(seen[0].url).not.toContain("test-key");
    expect(seen[0].headers?.Authorization).toBe("test-key");
    expect(photo.attribution).toBe("Photo by Sam on Pexels");
    expect(photo.license).toBe("Pexels License");
  });

  it("parse Unsplash with referral params and download tracking URL", async () => {
    process.env.UNSPLASH_ACCESS_KEY = "u-key";
    const ctx = ctxFor({
      "api.unsplash.com": {
        results: [{ width: 4000, height: 3000, alt_description: "Porto", urls: { regular: "https://images.unsplash.com/x" }, links: { html: "https://unsplash.com/photos/x", download_location: "https://api.unsplash.com/photos/x/download" }, user: { name: "Lee" } }],
      },
    });
    const [photo] = await unsplashProvider.search({ name: "Porto" }, ctx);
    expect(photo.sourceUrl).toContain("utm_source=sideby");
    expect(photo.trackUrl).toBe("https://api.unsplash.com/photos/x/download");
  });

  it("only apply to generic categories", () => {
    expect(stockAllowedFor("country", undefined)).toBe(true);
    expect(stockAllowedFor("smartphone", "consumer_product")).toBe(false);
  });
});

describe("page images", () => {
  it("reads og:image or twitter:image from Firecrawl metadata", () => {
    expect(pageImageUrl({ ogImage: ["https://a.test/og.jpg"] })).toBe("https://a.test/og.jpg");
    expect(pageImageUrl({ twitterImage: "https://a.test/t.jpg" })).toBe("https://a.test/t.jpg");
    expect(pageImageUrl({})).toBeUndefined();
  });

  it("trusts only the entity's own site or its own product page", () => {
    const hint = (pageUrl: string, pageTitle: string) => ({ pageUrl, pageTitle, entityName: "Stripe", imageUrl: "/og.png" });
    expect(isOfficialPage(hint("https://stripe.com/", "Stripe"), { name: "Stripe" })).toBe(true);
    expect(isOfficialPage(hint("https://techblog.example/stripe-review", "Stripe review"), { name: "Stripe" })).toBe(false);
    expect(isOfficialPage({ pageUrl: "https://store.google.com/pixel-9", pageTitle: "Pixel 9 Pro – Google Store", entityName: "Google Pixel 9", imageUrl: "/a.jpg" }, { name: "Google Pixel 9" })).toBe(false);
  });

  it("resolves relative URLs, ignores other entities and http images", () => {
    const hints = [
      { pageUrl: "https://stripe.com/", pageTitle: "Stripe", entityName: "Stripe", imageUrl: "/og.png" },
      { pageUrl: "https://paddle.com/", pageTitle: "Paddle", entityName: "Paddle", imageUrl: "/p.png" },
      { pageUrl: "https://stripe.com/x", pageTitle: "x", entityName: "Stripe", imageUrl: "http://stripe.com/insecure.png" },
    ];
    const found = pageCandidates(hints, { name: "Stripe", type: "software platform" });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ url: "https://stripe.com/og.png", official: true, role: "screenshot", origin: "page" });
  });
});
