import { z } from "zod";
import { MIN_HEIGHT, MIN_WIDTH } from "../validate.js";
import { entityKind, exactTitle, inferRole, isNoiseTitle, isOpenLicense, stripHtml, titleMatchesEntity } from "../text.js";
import type { ImageCandidate, ImageContext, ImageEntity, ImageProvider } from "../types.js";

const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const RASTER = /\.(jpe?g|png|webp)$/i;
const RASTER_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

const MetaValue = z.object({ value: z.string().optional() }).passthrough();
const ImageInfoSchema = z.object({
  url: z.string().optional(),
  thumburl: z.string().optional(),
  descriptionurl: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  size: z.number().optional(),
  mime: z.string().optional(),
  extmetadata: z
    .object({
      LicenseShortName: MetaValue.optional(),
      Artist: MetaValue.optional(),
      ImageDescription: MetaValue.optional(),
      NonFree: MetaValue.optional(),
    })
    .partial()
    .optional(),
});
const FilePagesSchema = z.object({
  query: z
    .object({
      pages: z.array(
        z.object({
          title: z.string(),
          index: z.number().optional(),
          imageinfo: z.array(ImageInfoSchema).optional(),
        }),
      ),
    })
    .optional(),
});
const ArticlePagesSchema = z.object({
  query: z
    .object({
      pages: z.array(
        z.object({
          title: z.string(),
          index: z.number().optional(),
          description: z.string().optional(),
          pageimage: z.string().optional(),
          pageprops: z.record(z.string(), z.unknown()).optional(),
        }),
      ),
    })
    .optional(),
});

type FileInfo = { title: string; info: z.infer<typeof ImageInfoSchema>; index: number };

function apiUrl(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

const IMAGEINFO = {
  prop: "imageinfo",
  iiprop: "url|size|mime|extmetadata",
  iiurlwidth: "1000",
  iiextmetadatafilter: "LicenseShortName|Artist|ImageDescription|NonFree",
};

function toCandidate(file: FileInfo, entity: ImageEntity, extra: Partial<ImageCandidate>): ImageCandidate | null {
  const { info } = file;
  const license = info.extmetadata?.LicenseShortName?.value?.trim();
  if (!info.mime || !RASTER_MIME.has(info.mime) || !isOpenLicense(license) || info.extmetadata?.NonFree?.value) return null;
  if (!info.width || !info.height || info.width < MIN_WIDTH || info.height < MIN_HEIGHT) return null;
  if (info.size && info.size > 60 * 1024 * 1024) return null;
  const shown = info.thumburl && info.width > 1000 ? info.thumburl : info.url;
  const sourceUrl = info.descriptionurl;
  if (!shown || !sourceUrl) return null;
  const artist = stripHtml(info.extmetadata?.Artist?.value, 80);
  const name = file.title.replace(/^File:/, "");
  return {
    url: shown,
    title: name,
    description: stripHtml(info.extmetadata?.ImageDescription?.value, 160),
    role: inferRole(name, entityKind(entity.type, entity.category) === "general" ? "photo" : "product"),
    origin: "commons",
    source: "Wikimedia Commons",
    sourceUrl,
    width: info.width,
    height: info.height,
    license,
    attribution: [artist, license].filter(Boolean).join(" · ") || undefined,
    verified: true,
    ...extra,
  };
}

async function fileInfos(ctx: ImageContext, base: string, params: Record<string, string>): Promise<FileInfo[]> {
  const raw = await ctx.fetchJson(apiUrl(base, { action: "query", format: "json", formatversion: "2", ...params }));
  const parsed = FilePagesSchema.safeParse(raw);
  if (!parsed.success) return [];
  return (parsed.data.query?.pages ?? [])
    .filter((page) => page.imageinfo?.[0])
    .map((page) => ({ title: page.title, info: page.imageinfo![0], index: page.index ?? 99 }))
    .sort((a, b) => a.index - b.index);
}

export const wikipediaProvider: ImageProvider = {
  name: "Wikipedia",
  kind: "open",
  isConfigured: () => true,
  async search(entity, ctx) {
    const raw = await ctx.fetchJson(
      apiUrl(WIKIPEDIA_API, {
        action: "query",
        format: "json",
        formatversion: "2",
        generator: "search",
        gsrsearch: entity.name,
        gsrlimit: "3",
        gsrnamespace: "0",
        prop: "pageimages|description|pageprops",
        piprop: "name",
        ppprop: "disambiguation",
      }),
    );
    const parsed = ArticlePagesSchema.safeParse(raw);
    if (!parsed.success) return [];
    const articles = (parsed.data.query?.pages ?? [])
      .filter((page) => !page.pageprops?.disambiguation && page.pageimage && RASTER.test(page.pageimage))
      .filter((page) => titleMatchesEntity(page.title, entity.name))
      .sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
    if (articles.length === 0) return [];
    const byFile = new Map(articles.map((article) => [`File:${article.pageimage!.replace(/_/g, " ")}`, article]));
    const infos = await fileInfos(ctx, COMMONS_API, { titles: [...byFile.keys()].join("|"), ...IMAGEINFO });
    const out: ImageCandidate[] = [];
    for (const file of infos) {
      const article = byFile.get(file.title);
      if (!article) continue;
      const candidate = toCandidate(file, entity, {
        origin: "wikipedia",
        source: "Wikipedia",
        title: `${article.title} (lead image of Wikipedia article) — ${file.title.replace(/^File:/, "")}`,
        description: article.description,
        exactTitle: exactTitle(article.title, entity.name),
      });
      if (candidate) out.push(candidate);
    }
    return out;
  },
};

function extraSearches(entity: ImageEntity): string[] {
  const kind = entityKind(entity.type, entity.category);
  const quoted = `"${entity.name.replace(/"/g, "")}"`;
  if (kind === "hardware") return [`${quoted} (PCB OR internals OR teardown OR motherboard OR board) filetype:bitmap`];
  if (kind === "software") return [`${quoted} (architecture OR diagram OR screenshot) filetype:bitmap`];
  return [];
}

export const commonsProvider: ImageProvider = {
  name: "Wikimedia Commons",
  kind: "open",
  isConfigured: () => true,
  async search(entity, ctx) {
    const queries = [`"${entity.name.replace(/"/g, "")}" filetype:bitmap`, ...extraSearches(entity)];
    const out: ImageCandidate[] = [];
    for (const query of queries) {
      const infos = await fileInfos(ctx, COMMONS_API, {
        generator: "search",
        gsrnamespace: "6",
        gsrsearch: query,
        gsrlimit: "8",
        ...IMAGEINFO,
      });
      for (const file of infos) {
        const name = file.title.replace(/^File:/, "");
        if (isNoiseTitle(name) || !RASTER.test(name) || !titleMatchesEntity(name, entity.name)) continue;
        const candidate = toCandidate(file, entity, {});
        if (candidate && !out.some((existing) => existing.url === candidate.url)) out.push(candidate);
      }
    }
    return out;
  },
};

