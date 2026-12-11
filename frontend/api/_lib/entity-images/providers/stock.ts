import { z } from "zod";
import { isGenericCategory } from "../text.js";
import type { ImageCandidate, ImageProvider } from "../types.js";

const PexelsSchema = z.object({
  photos: z.array(
    z.object({
      url: z.string(),
      width: z.number(),
      height: z.number(),
      photographer: z.string().optional(),
      alt: z.string().nullish(),
      src: z.object({ large: z.string() }),
    }),
  ),
});

const UnsplashSchema = z.object({
  results: z.array(
    z.object({
      width: z.number(),
      height: z.number(),
      alt_description: z.string().nullish(),
      description: z.string().nullish(),
      urls: z.object({ regular: z.string() }),
      links: z.object({ html: z.string(), download_location: z.string().optional() }),
      user: z.object({ name: z.string().optional() }),
    }),
  ),
});

const hasKey = (name: string) => Boolean(process.env[name]?.trim());

/** Stock photos are only appropriate for generic subjects (places, food, venues), never a specific consumer product. */
export const stockAllowedFor = (type: string | undefined, category: string | undefined) => isGenericCategory(type, category);

export const pexelsProvider: ImageProvider = {
  name: "Pexels",
  kind: "stock",
  isConfigured: () => hasKey("PEXELS_API_KEY"),
  async search(entity, ctx) {
    const key = process.env.PEXELS_API_KEY?.trim();
    if (!key) return [];
    const url = new URL("https://api.pexels.com/v1/search");
    url.searchParams.set("query", entity.name);
    url.searchParams.set("per_page", "4");
    url.searchParams.set("orientation", "landscape");
    const parsed = PexelsSchema.safeParse(await ctx.fetchJson(url.toString(), { headers: { Authorization: key } }));
    if (!parsed.success) return [];
    return parsed.data.photos.map((photo): ImageCandidate => ({
      url: photo.src.large,
      title: photo.alt?.trim() || `Photo of ${entity.name}`,
      role: "place",
      origin: "stock",
      source: "Pexels",
      sourceUrl: photo.url,
      width: photo.width,
      height: photo.height,
      license: "Pexels License",
      attribution: `Photo by ${photo.photographer ?? "Pexels contributor"} on Pexels`,
      verified: true,
    }));
  },
};

export const unsplashProvider: ImageProvider = {
  name: "Unsplash",
  kind: "stock",
  isConfigured: () => hasKey("UNSPLASH_ACCESS_KEY"),
  async search(entity, ctx) {
    const key = process.env.UNSPLASH_ACCESS_KEY?.trim();
    if (!key) return [];
    const url = new URL("https://api.unsplash.com/search/photos");
    url.searchParams.set("query", entity.name);
    url.searchParams.set("per_page", "4");
    url.searchParams.set("orientation", "landscape");
    const parsed = UnsplashSchema.safeParse(await ctx.fetchJson(url.toString(), { headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" } }));
    if (!parsed.success) return [];
    return parsed.data.results.map((photo): ImageCandidate => {
      const html = new URL(photo.links.html);
      html.searchParams.set("utm_source", "sideby");
      html.searchParams.set("utm_medium", "referral");
      return {
        url: photo.urls.regular,
        title: photo.alt_description?.trim() || photo.description?.trim() || `Photo of ${entity.name}`,
        role: "place",
        origin: "stock",
        source: "Unsplash",
        sourceUrl: html.toString(),
        width: photo.width,
        height: photo.height,
        license: "Unsplash License",
        attribution: `Photo by ${photo.user.name ?? "Unsplash contributor"} on Unsplash`,
        verified: true,
        trackUrl: photo.links.download_location,
      };
    });
  },
};
