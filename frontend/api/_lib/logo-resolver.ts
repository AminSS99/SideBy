/**
 * Finds the logo for any compared option: a model says which brand the name
 * means, the image is fetched from Wikidata or that brand's own site, and a
 * vision model looks at it before it is shown. Nothing here is a fixed list.
 */
import { createHash } from "node:crypto";
import { readImageSize } from "./entity-images/validate.js";
import { logger } from "./log.js";
import { assertSafePublicUrl } from "./webhook-url.js";

export const MAX_LOGO_NAME = 80;
const MAX_LOGO_BYTES = 180 * 1024;
const MAX_HTML_BYTES = 400 * 1024;
// A well-known city or company has a very large Wikidata record.
const MAX_WIKIDATA_BYTES = 6 * 1024 * 1024;
const MIN_LOGO_SIDE = 32;
const MAX_REDIRECTS = 4;
const FETCH_TIMEOUT_MS = 5000;
const DEADLINE_MS = 20_000;
const USER_AGENT = "SideByLogoBot/1.0 (+https://sideby.ink)";

export type LogoKind = "brand" | "product" | "software" | "organization" | "place" | "generic" | "person" | "unknown";

export interface LogoIdentity {
  kind: LogoKind;
  /** Whose logo represents the option: the product's own, otherwise its maker's. */
  name: string;
  domain: string | null;
}

export type LogoVerdict = "match" | "mismatch" | "unsure";

export interface LogoImage {
  type: "image/png" | "image/jpeg" | "image/webp";
  data: string;
}

export interface LogoRecord extends LogoImage {
  source: "wikidata" | "website" | "favicon";
  sourceUrl: string;
  verifiedBy: "vision" | "source";
}

export interface LogoDeps {
  /** `other` is the option it is compared with, which settles names like "Neon". */
  identify: (name: string, signal: AbortSignal, other?: string) => Promise<LogoIdentity | null>;
  /** A logo already saved for this brand, so one brand is only fetched once. */
  known?: (identity: LogoIdentity) => Promise<LogoRecord | null>;
  /** Null when no vision model can be asked right now. */
  look: (image: LogoImage, identity: LogoIdentity, signal: AbortSignal) => Promise<LogoVerdict | null>;
  /** Web search for the official site, used only when the model's guess leads nowhere. */
  findDomain: (name: string, signal: AbortSignal, other?: string) => Promise<string | null>;
  fetchImpl: typeof fetch;
  assertPublic: (url: string) => Promise<void>;
}

interface Candidate {
  url: string;
  source: LogoRecord["source"];
  /** The source itself ties this image to the brand, without the model's help. */
  proven: boolean;
}

export function normalizeLogoName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const name = value.normalize("NFKC").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return name && name.length <= MAX_LOGO_NAME ? name : null;
}

export const logoKey = (name: string) => createHash("sha256").update(name.toLowerCase()).digest("hex");

const squash = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");

export function cleanDomain(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const host = new URL(value.includes("://") ? value : `https://${value}`).hostname.toLowerCase().replace(/^www\./, "");
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

const sameSite = (a: string, b: string) => a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);

/** GET with the SSRF check on every hop, a timeout and a size cap. */
async function safeGet(url: string, accept: string, limit: number, deps: LogoDeps, signal: AbortSignal) {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = new URL(current);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    await deps.assertPublic(current);
    const response = await deps.fetchImpl(current, {
      redirect: "manual",
      headers: { Accept: accept, "User-Agent": USER_AGENT },
      signal: AbortSignal.any([signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]),
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      void response.body?.cancel().catch(() => undefined);
      current = new URL(location, current).toString();
      continue;
    }
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    let truncated = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
      if (total > limit) {
        truncated = true;
        void reader.cancel().catch(() => undefined);
        break;
      }
    }
    return { bytes: Buffer.concat(chunks).subarray(0, limit), truncated, url: current };
  }
  return null;
}

/** The file's own bytes decide the type; SVG and ICO are never served. */
function sniff(bytes: Buffer): LogoImage["type"] | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes.toString("latin1", 1, 4) === "PNG") return "image/png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.length > 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

async function download(url: string, deps: LogoDeps, signal: AbortSignal): Promise<LogoImage | null> {
  const file = await safeGet(url, "image/png,image/webp,image/jpeg", MAX_LOGO_BYTES, deps, signal);
  if (!file || file.truncated) return null;
  const type = sniff(file.bytes);
  if (!type) return null;
  const size = readImageSize(file.bytes);
  if (size && (size.width < MIN_LOGO_SIDE || size.height < MIN_LOGO_SIDE)) return null;
  return { type, data: file.bytes.toString("base64") };
}

type Claims = Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>>;
interface WikidataEntity {
  labels?: { en?: { value: string } };
  aliases?: { en?: Array<{ value: string }> };
  claims?: Claims;
  sitelinks?: Record<string, unknown>;
}

const claimValues = (claims: Claims | undefined, property: string): unknown[] =>
  (claims?.[property] ?? []).map((claim) => claim.mainsnak?.datavalue?.value).filter(Boolean);

interface WikidataReply {
  search?: Array<{ id: string }>;
  entities?: Record<string, WikidataEntity>;
}

async function wikidata(params: Record<string, string>, deps: LogoDeps, signal: AbortSignal): Promise<WikidataReply | null> {
  const url = new URL("https://www.wikidata.org/w/api.php");
  for (const [key, value] of Object.entries({ format: "json", ...params })) url.searchParams.set(key, value);
  const response = await safeGet(url.toString(), "application/json", MAX_WIKIDATA_BYTES, deps, signal);
  return response && !response.truncated ? JSON.parse(response.bytes.toString("utf8")) : null;
}

/** Logo files of the Wikidata item that is demonstrably the identified brand. */
async function wikidataCandidates(identity: LogoIdentity, deps: LogoDeps, signal: AbortSignal): Promise<Candidate[]> {
  const found = await wikidata({ action: "wbsearchentities", search: identity.name, language: "en", type: "item", limit: "5" }, deps, signal);
  const ids = (found?.search ?? []).map((item) => item.id);
  if (!ids.length) return [];
  // Several records can share a name or a website (a football club and its basketball side),
  // so take the best match, and between equals the one more of the world writes about.
  let best: { rank: number; fame: number; files: string[] } | null = null;
  for (const id of ids.slice(0, 3)) {
    const data = await wikidata({ action: "wbgetentities", ids: id, props: "claims|labels|aliases|sitelinks", languages: "en" }, deps, signal);
    const entity: WikidataEntity | undefined = data?.entities?.[id];
    if (!entity) continue;
    const isHuman = claimValues(entity.claims, "P31").some((value) => (value as { id?: string }).id === "Q5");
    if (isHuman) continue;
    const sites = claimValues(entity.claims, "P856").map(cleanDomain).filter((site): site is string => Boolean(site));
    const siteMatches = Boolean(identity.domain) && sites.some((site) => sameSite(site, identity.domain!));
    const names = [entity.labels?.en?.value, ...(entity.aliases?.en ?? []).map((alias) => alias.value)].filter(Boolean) as string[];
    const nameMatches = names.some((name) => squash(name) === squash(identity.name));
    // A namesake with a different website is a different thing.
    if (!siteMatches && !(nameMatches && (!identity.domain || !sites.length || identity.kind === "place"))) continue;
    // P8972 small icon, P154 logo; places use their flag or coat of arms.
    const properties = identity.kind === "place" ? ["P41", "P94"] : ["P8972", "P154"];
    const files = properties.flatMap((property) => claimValues(entity.claims, property).slice(-1)).filter((file): file is string => typeof file === "string");
    if (!files.length) continue;
    const match = { rank: (siteMatches ? 2 : 0) + (nameMatches ? 1 : 0), fame: Object.keys(entity.sitelinks ?? {}).length, files };
    if (!best || match.rank > best.rank || (match.rank === best.rank && match.fame > best.fame)) best = match;
  }
  return (best?.files.slice(0, 2) ?? []).map((file) => ({
    url: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=250`,
    source: "wikidata" as const,
    proven: true,
  }));
}

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find(Boolean);

/** The brand site's own icons, largest first. */
async function websiteCandidates(identity: LogoIdentity, deps: LogoDeps, signal: AbortSignal): Promise<Candidate[]> {
  const { domain } = identity;
  if (!domain) return [];
  const label = squash(domain.split(".").slice(-2, -1)[0] ?? "");
  let proven = label === squash(identity.name);
  const icons: Array<{ url: string; weight: number }> = [];

  const page = await safeGet(`https://${domain}/`, "text/html", MAX_HTML_BYTES, deps, signal).catch(() => null);
  if (page) {
    const html = page.bytes.toString("utf8");
    const titles = [/<title[^>]*>([^<]*)/i.exec(html)?.[1], ...(html.match(/<meta[^>]+og:site_name[^>]*>/gi) ?? []).map((tag) => attribute(tag, "content"))];
    proven ||= titles.some((title) => title && squash(title).includes(squash(identity.name)));
    for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
      const rel = attribute(tag, "rel")?.toLowerCase() ?? "";
      const href = attribute(tag, "href");
      if (!href || !/(^|\s)(apple-touch-icon(-precomposed)?|icon)(\s|$)/.test(rel)) continue;
      try {
        const size = Number(attribute(tag, "sizes")?.split("x")[0]) || 0;
        icons.push({ url: new URL(href, page.url).toString(), weight: rel.startsWith("apple") ? 1000 + size : size });
      } catch {
        /* a malformed href is not a candidate */
      }
    }
  }
  icons.sort((a, b) => b.weight - a.weight);
  return [
    ...icons.slice(0, 3).map((icon) => ({ url: icon.url, source: "website" as const, proven })),
    { url: `https://${domain}/apple-touch-icon.png`, source: "website" as const, proven },
    { url: `https://www.google.com/s2/favicons?domain=${domain}&sz=128`, source: "favicon" as const, proven },
  ];
}

/**
 * The first candidate that survives inspection. A vision "mismatch" always
 * rejects; an image nobody could judge is shown only when its source already
 * ties it to the brand.
 */
export async function resolveLogo(name: string, deps: LogoDeps, other?: string): Promise<LogoRecord | null> {
  const signal = AbortSignal.timeout(DEADLINE_MS);
  const identified = await deps.identify(name, signal, other);
  const identity: LogoIdentity = identified
    ? { ...identified, name: normalizeLogoName(identified.name) ?? name, domain: cleanDomain(identified.domain) }
    : { kind: "unknown", name, domain: null };
  if (identity.kind === "person" || identity.kind === "generic") return null;

  const saved = await deps.known?.(identity);
  if (saved) return saved;
  const first = await firstVerified(identity, [wikidataCandidates, websiteCandidates], deps, signal);
  if (first || signal.aborted) return first;
  const domain = cleanDomain(await deps.findDomain(identity.name, signal, other).catch(() => null));
  if (!domain || domain === identity.domain) return null;
  return firstVerified({ ...identity, domain }, [websiteCandidates], deps, signal);
}

async function firstVerified(
  identity: LogoIdentity,
  sources: Array<typeof websiteCandidates>,
  deps: LogoDeps,
  signal: AbortSignal,
): Promise<LogoRecord | null> {
  // A wide wordmark is unreadable in a small tile, so it waits for a squarer icon.
  let wide: LogoRecord | null = null;
  for (const source of sources) {
    const candidates = await source(identity, deps, signal).catch((error) => {
      logger.warn("Logo source failed", { name: identity.name, error: error instanceof Error ? error.message : "unknown" });
      return [] as Candidate[];
    });
    for (const candidate of candidates) {
      if (signal.aborted) return null;
      const image = await download(candidate.url, deps, signal).catch(() => null);
      if (!image) continue;
      const verdict = await deps.look(image, identity, signal).catch(() => null);
      if (verdict === "mismatch" || (verdict !== "match" && !candidate.proven)) continue;
      const logo: LogoRecord = { ...image, source: candidate.source, sourceUrl: candidate.url, verifiedBy: verdict === "match" ? "vision" : "source" };
      const size = readImageSize(Buffer.from(image.data, "base64"));
      if (size && size.width > size.height * 2) {
        wide ??= logo;
        continue;
      }
      return logo;
    }
  }
  return wide;
}

export const defaultPublicCheck = assertSafePublicUrl;
