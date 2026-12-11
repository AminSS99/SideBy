import type { EntityImageRole, ImageCandidate, ImageEntity } from "./types.js";

const VARIANT_WORDS = new Set(["pro", "max", "plus", "ultra", "mini", "xl", "fold", "lite", "se", "air", "ti", "super", "slim"]);
const NOISE = /\b(\d{3,4}p|vp9|opus|fps|hands-?on|screenshot from|thumbnail|wallpaper|poster|banner|vector)\b|\.(svg|gif)$/i;

export function normalizeText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^file:/, "")
    .replace(/\.(jpe?g|png|webp|avif)$/i, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function tokens(value: string): string[] {
  return normalizeText(value).split(" ").filter(Boolean);
}

export function isNoiseTitle(title: string): boolean {
  return NOISE.test(title);
}

function hasAllTokens(titleTokens: Set<string>, entityTokens: string[]): boolean {
  return entityTokens.length > 0 && entityTokens.every((token) => titleTokens.has(token));
}

/** Entity tokens, plus the same without a leading brand word when a model number remains ("Google Pixel 9" also matches "Pixel 9"). */
function entityTokenVariants(entityName: string): string[][] {
  const full = tokens(entityName).filter((token) => token !== "the");
  const variants = [full];
  const rest = full.slice(1);
  if (rest.length >= 2 && rest.some((token) => /\d/.test(token))) variants.push(rest);
  return variants;
}

/** Every entity token appears in the title, and the title adds no unrequested variant word (Pro, Max, ...). */
export function titleMatchesEntity(title: string, entityName: string): boolean {
  const titleTokens = new Set(tokens(title));
  return entityTokenVariants(entityName).some((variant) => {
    if (!hasAllTokens(titleTokens, variant)) return false;
    const requested = new Set(tokens(entityName));
    return ![...titleTokens].some((token) => VARIANT_WORDS.has(token) && !requested.has(token));
  });
}

const ROLE_WORDS = new Set([
  "logo", "wordmark", "pcb", "board", "internals", "internal", "teardown", "motherboard", "circuit", "diagram",
  "architecture", "schematic", "screenshot", "flowchart", "infographic", "front", "back", "rear", "top", "bottom", "side", "view", "the", "of", "a", "and", "file", "main",
  "flag", "map", "outline", "satellite",
]);

/** For unreviewed extra images: the title may add only role words (logo, PCB, diagram...) to the entity name, nothing else. */
export function titleIsOnlyEntityAndRole(title: string, entityName: string): boolean {
  const titleTokens = tokens(title.replace(/[\s_-]*\d{1,2}\s*$/, ""));
  return entityTokenVariants(entityName).some((variant) => {
    const entitySet = new Set(variant);
    return hasAllTokens(new Set(titleTokens), variant) && titleTokens.every((token) => entitySet.has(token) || ROLE_WORDS.has(token));
  });
}

export function exactTitle(title: string, entityName: string): boolean {
  return normalizeText(title) === normalizeText(entityName);
}

export function inferRole(title: string, fallback: EntityImageRole): EntityImageRole {
  const text = normalizeText(title);
  if (/\b(pcb|internals?|teardown|motherboard|circuit board|disassembl\w*|die shot|inside)\b/.test(text)) return "internals";
  if (/\b(diagram|architecture|schematic|flowchart|infographic)\b/.test(text)) return "diagram";
  if (/\b(logo|wordmark|crest|emblem)\b/.test(text)) return "logo";
  if (/\bscreenshot\b/.test(text)) return "screenshot";
  return fallback;
}

export function stripHtml(value: string | undefined, max = 200): string | undefined {
  if (!value) return undefined;
  const text = value
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, max) : undefined;
}

const OPEN_LICENSE = /^(cc0|cc[ -]by|cc[ -]by[ -]sa|public domain|pd|pdm|attribution)/i;
export function isOpenLicense(license: string | undefined): boolean {
  return Boolean(license && OPEN_LICENSE.test(license.trim()));
}

const GENERIC_TYPES = /\b(country|countries|city|cities|place|places|destination|travel|region|island|beach|food|dish|cuisine|park|venue|stadium|landmark|nature|animal|course|university|school)\b/i;
export function isGenericCategory(type: string | undefined, category: string | undefined): boolean {
  const haystack = `${type ?? ""} ${category ?? ""}`;
  return GENERIC_TYPES.test(haystack) || /^(travel|places|food|education|lifestyle)$/i.test(category ?? "");
}

const HARDWARE_TYPES = /\b(phone|smartphone|laptop|notebook|gpu|graphics|card|motherboard|cpu|processor|chip|console|tablet|camera|headphone|watch|hardware|device|keyboard|monitor|router|server)\b/i;
const SOFTWARE_TYPES = /\b(framework|library|language|sdk|database|platform|software|tool|service|saas|app)\b/i;

export function entityKind(type: string | undefined, category: string | undefined): "hardware" | "software" | "general" {
  const haystack = `${type ?? ""} ${category ?? ""}`;
  if (HARDWARE_TYPES.test(haystack)) return "hardware";
  if (SOFTWARE_TYPES.test(haystack)) return "software";
  return "general";
}

export function candidateMatchesContext(candidate: ImageCandidate, entity: ImageEntity): boolean {
  if (candidate.origin === "page" && candidate.official) return true;
  const metadata = normalizeText(`${candidate.title} ${candidate.description ?? ""}`);
  const context = `${entity.type ?? ""} ${entity.category ?? ""}`;
  if (entityKind(entity.type, entity.category) === "software") {
    if (/\b(commune|municipality|village|landscape|skyline|mountain|seaside|church|cathedral)\b/.test(metadata)) return false;
    const softwareSubject = /\b(software|framework|javascript|typescript|programming|frontend|sdk|database|application)\b|\bvue js\b/.test(metadata);
    if (!softwareSubject && !titleIsOnlyEntityAndRole(candidate.title, entity.name)) return false;
  }
  if (/\b(football|soccer|basketball|team|club|sports)\b/i.test(context)) {
    const nameTokens = new Set(tokens(entity.name));
    const subjectMetadata = metadata.split(" ").filter((token) => !nameTokens.has(token)).join(" ");
    if (/\b(city|municipality|stadium|venue|museum|trophy|skyline|palacio|camp nou)\b/.test(subjectMetadata)) return false;
    if (!/\b(football|soccer|basketball|team|club|players|squad|crest)\b/.test(metadata) && !titleIsOnlyEntityAndRole(candidate.title, entity.name)) return false;
  }
  if (/\b(country|countries|nation)\b/i.test(context)) {
    if (candidate.origin === "wikipedia") {
      if (!/\b(country|nation|sovereign state|republic|kingdom)\b/.test(normalizeText(candidate.description ?? ""))) return false;
    }
    const imageTitle = candidate.origin === "wikipedia" ? candidate.title.split(" — ").at(-1) ?? candidate.title : candidate.title;
    if (!titleIsOnlyEntityAndRole(imageTitle, entity.name)) return false;
  }
  return true;
}
