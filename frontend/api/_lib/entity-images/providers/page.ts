import { httpUrlOrNull } from "../../safe-url.js";
import { entityKind, normalizeText, titleMatchesEntity, tokens } from "../text.js";
import type { ImageCandidate, ImageEntity, PageImageHint } from "../types.js";

const MULTI_PART_TLDS = new Set(["co", "com", "org", "net", "gov", "ac"]);

function registrableLabel(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, "").split(".");
  if (parts.length <= 1) return parts[0] ?? "";
  const tld = parts[parts.length - 1];
  const second = parts[parts.length - 2];
  return parts.length >= 3 && tld.length === 2 && MULTI_PART_TLDS.has(second) ? parts[parts.length - 3] : second;
}

/** The page is the entity's own site, or its own product page on a brand site, so its og:image is trustworthy. */
export function isOfficialPage(hint: PageImageHint, entity: ImageEntity): boolean {
  let host: string;
  try {
    host = new URL(hint.pageUrl).hostname;
  } catch {
    return false;
  }
  const label = normalizeText(registrableLabel(host));
  const entityTokens = tokens(entity.name);
  if (!label || entityTokens.length === 0) return false;
  if (label === entityTokens.join("")) return true;
  return entityTokens.includes(label) && label.length >= 4 && titleMatchesEntity(hint.pageTitle, entity.name);
}

export function pageCandidates(hints: PageImageHint[], entity: ImageEntity): ImageCandidate[] {
  const seen = new Set<string>();
  const out: ImageCandidate[] = [];
  const kind = entityKind(entity.type, entity.category);
  for (const hint of hints) {
    if (normalizeText(hint.entityName) !== normalizeText(entity.name)) continue;
    let resolved: string | null;
    try {
      resolved = httpUrlOrNull(new URL(hint.imageUrl, hint.pageUrl).toString());
    } catch {
      continue;
    }
    if (!resolved || !resolved.startsWith("https://") || seen.has(resolved)) continue;
    seen.add(resolved);
    let host = "";
    try {
      host = new URL(hint.pageUrl).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    out.push({
      url: resolved,
      title: `${hint.pageTitle || host} (page preview image)`,
      role: kind === "software" ? "screenshot" : "product",
      origin: "page",
      source: host,
      sourceUrl: hint.pageUrl,
      attribution: `Image from ${host}`,
      official: isOfficialPage(hint, entity),
    });
  }
  return out.slice(0, 3);
}

/** Picks the first usable preview image from Firecrawl metadata that the existing extraction call already returned. */
export function pageImageUrl(metadata: { ogImage?: unknown; twitterImage?: unknown } | undefined): string | undefined {
  for (const value of [metadata?.ogImage, metadata?.twitterImage]) {
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === "string" && first.length <= 2048 && first.trim()) return first.trim();
  }
  return undefined;
}
