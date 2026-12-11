import { z } from "zod";
import { entityKind, inferRole, isNoiseTitle, isOpenLicense, titleMatchesEntity } from "../text.js";
import type { ImageCandidate, ImageProvider } from "../types.js";

const ResultSchema = z.object({
  title: z.string().optional(),
  thumbnail: z.string().optional(),
  foreign_landing_url: z.string().optional(),
  creator: z.string().nullish(),
  license: z.string().optional(),
  license_version: z.string().nullish(),
  width: z.number().nullish(),
  height: z.number().nullish(),
  filetype: z.string().nullish(),
  mature: z.boolean().optional(),
});
const ResponseSchema = z.object({ results: z.array(ResultSchema) });

function licenseLabel(license: string | undefined, version: string | null | undefined): string | undefined {
  if (!license) return undefined;
  const upper = license.toLowerCase() === "cc0" ? "CC0" : license.toLowerCase() === "pdm" ? "Public domain" : `CC ${license.toUpperCase()}`;
  return version && !/^(CC0|Public domain)$/.test(upper) ? `${upper} ${version}` : upper;
}

export const openverseProvider: ImageProvider = {
  name: "Openverse",
  kind: "open",
  isConfigured: () => true,
  async search(entity, ctx) {
    const url = new URL("https://api.openverse.org/v1/images/");
    url.searchParams.set("q", entity.name);
    url.searchParams.set("license_type", "commercial");
    url.searchParams.set("category", "photograph");
    url.searchParams.set("extension", "jpg,png");
    url.searchParams.set("mature", "false");
    url.searchParams.set("page_size", "6");
    const parsed = ResponseSchema.safeParse(await ctx.fetchJson(url.toString()));
    if (!parsed.success) return [];
    const fallbackRole = entityKind(entity.type, entity.category) === "general" ? "photo" : "product";
    const out: ImageCandidate[] = [];
    for (const item of parsed.data.results) {
      const title = item.title?.trim() ?? "";
      const license = licenseLabel(item.license, item.license_version);
      if (!item.thumbnail || !item.foreign_landing_url || !title || item.mature) continue;
      if (isNoiseTitle(title) || !titleMatchesEntity(title, entity.name) || !isOpenLicense(license)) continue;
      if (item.width && item.height && (item.width < 400 || item.height < 300)) continue;
      out.push({
        url: item.thumbnail,
        title,
        role: inferRole(title, fallbackRole),
        origin: "openverse",
        source: "Openverse",
        sourceUrl: item.foreign_landing_url,
        width: item.width ?? undefined,
        height: item.height ?? undefined,
        license,
        attribution: [item.creator?.trim(), license].filter(Boolean).join(" · ") || undefined,
      });
    }
    return out;
  },
};
