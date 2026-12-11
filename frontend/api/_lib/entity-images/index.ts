import { ENTITY_IMAGE_HARD_MAX, readEntityImages, type EntityImage } from "../../../src/lib/entityImages.js";
import { logger } from "../log.js";
import { configuredQuota } from "../plan-limits.js";
import { redisGet, redisSet } from "../redis.js";
import { assertSafeWebhookUrl } from "../webhook-url.js";
import { pageCandidates } from "./providers/page.js";
import { openverseProvider } from "./providers/openverse.js";
import { pexelsProvider, stockAllowedFor, unsplashProvider } from "./providers/stock.js";
import { commonsProvider, wikipediaProvider } from "./providers/wikimedia.js";
import { selectImages, type SelectionDeps } from "./select.js";
import { normalizeText } from "./text.js";
import type { ImageCandidate, ImageContext, ImageEntity, ImageProvider, PageImageHint } from "./types.js";
import { probeImage, structurallyValid, type ProbeResult } from "./validate.js";

export type { PageImageHint } from "./types.js";

export const MAX_FETCHES_PER_COMPARISON = 12;
export const MAX_MODEL_CALLS_PER_COMPARISON = 2;
export const DEADLINE_MS = 20_000;
const CACHE_TTL_FOUND = 7 * 24 * 3600;
const CACHE_TTL_NONE = 24 * 3600;
const PROVIDER_HOSTS = new Set([
  "en.wikipedia.org",
  "commons.wikimedia.org",
  "api.openverse.org",
  "api.pexels.com",
  "api.unsplash.com",
]);
const ROLE_ALT: Record<EntityImage["role"], string> = {
  product: "product photo",
  photo: "photo",
  place: "photo",
  internals: "internals",
  diagram: "diagram",
  screenshot: "screenshot",
  logo: "logo",
};

export type ResolveInput = {
  entities: ImageEntity[];
  pages?: PageImageHint[];
  userId?: string;
};

export type ResolveDeps = {
  now: () => Date;
  fetchImpl: typeof fetch;
  providers: ImageProvider[];
  cacheGet: (key: string) => Promise<unknown | null>;
  cacheSet: (key: string, value: unknown, ttlSeconds: number) => Promise<void>;
  budget: (name: string, cap: number) => Promise<{ allowed: boolean }>;
  generate: SelectionDeps["generate"] | null;
  probe: (url: string, options?: Parameters<typeof probeImage>[1]) => Promise<ProbeResult>;
  env: (name: string) => string | undefined;
};

const MODELS = [
  { id: "deepseek:deepseek-flash", provider: "deepseek", keyName: "DEEPSEEK_API_KEY" },
  { id: "gemini:gemini-4-hydrogen", provider: "gemini", keyName: "GEMINI_API_KEY" },
] as const;

export function imagesEnabled(env: (name: string) => string | undefined = (name) => process.env[name]): boolean {
  const value = env("ENTITY_IMAGES_ENABLED")?.trim().toLowerCase();
  return value !== "false" && value !== "0" && value !== "off";
}

export function maxImagesPerEntity(env: (name: string) => string | undefined = (name) => process.env[name]): number {
  const value = Number(env("ENTITY_IMAGE_MAX") ?? 4);
  return Number.isSafeInteger(value) && value >= 1 ? Math.min(value, ENTITY_IMAGE_HARD_MAX) : 4;
}

export function entityImageCacheKey(entity: ImageEntity, max: number): string {
  return `entity-images:v2:${normalizeText(entity.name)}:${normalizeText(entity.type ?? "unknown")}:${normalizeText(entity.category ?? "general") || "general"}:${max}`;
}

function defaultDeps(): ResolveDeps {
  return {
    now: () => new Date(),
    fetchImpl: fetch,
    providers: [wikipediaProvider, commonsProvider, openverseProvider, pexelsProvider, unsplashProvider],
    cacheGet: (key) => redisGet<unknown>(key),
    cacheSet: (key, value, ttl) => redisSet(key, value, ttl),
    budget: async (name, cap) => (await import("../rate-limit.js")).checkGlobalDailyBudget(name, cap),
    generate: null,
    probe: (url, options) => probeImage(url, options),
    env: (name) => process.env[name],
  };
}

/** Only the allowed models (deepseek-flash, gemini-4-hydrogen), only when their key exists, never any other configured provider. */
function defaultGenerate(env: ResolveDeps["env"], signal: AbortSignal): NonNullable<ResolveDeps["generate"]> {
  return async (messages) => {
    let lastError: unknown = new Error("No allowed image-selection model is configured.");
    for (const model of MODELS) {
      if (!env(model.keyName)?.trim()) continue;
      try {
        const { llmChat } = await import("../llm.js");
        const response = await llmChat(messages, { modelId: model.id, signal, allowFallback: false });
        if (response.provider !== model.provider) throw new Error("Unexpected model provider.");
        return response.content;
      } catch (error) {
        lastError = error;
        break;
      }
    }
    throw lastError;
  };
}

function authorText(candidate: ImageCandidate): string | undefined {
  return candidate.attribution?.slice(0, 240);
}

function toEntityImage(entityName: string, candidate: ImageCandidate, fetchedAt: string, size?: { width?: number; height?: number }): EntityImage {
  return {
    url: candidate.url,
    role: candidate.role,
    alt: `${entityName} ${ROLE_ALT[candidate.role]}`.slice(0, 200),
    source: candidate.source.slice(0, 60),
    sourceUrl: candidate.sourceUrl,
    ...(size?.width ?? candidate.width ? { width: size?.width ?? candidate.width } : {}),
    ...(size?.height ?? candidate.height ? { height: size?.height ?? candidate.height } : {}),
    ...(candidate.license ? { license: candidate.license.slice(0, 80) } : {}),
    ...(authorText(candidate) ? { attribution: authorText(candidate) } : {}),
    fetchedAt,
  };
}

/**
 * Best-effort image stage: never throws, never touches the job's AI/cost/time guardrails.
 * Returns one ordered image list per input entity (first = hero; empty = fall back to logo/monogram).
 */
export async function resolveEntityImages(input: ResolveInput, overrides: Partial<ResolveDeps> = {}): Promise<EntityImage[][]> {
  const empty = input.entities.map(() => [] as EntityImage[]);
  const deps: ResolveDeps = { ...defaultDeps(), ...overrides };
  try {
    if (!imagesEnabled(deps.env)) return empty;
    const max = maxImagesPerEntity(deps.env);
    const deadline = AbortSignal.timeout(DEADLINE_MS);
    const state = { fetches: 0, modelCalls: 0, providerSearches: 0, modelUsed: 0 };
    const providerCap = configuredQuota("ENTITY_IMAGE_PROVIDER_DAILY_CAP", 300);
    const modelCap = configuredQuota("ENTITY_IMAGE_DAILY_CALL_CAP", 60);

    const ctx: ImageContext = {
      now: deps.now,
      signal: deadline,
      fetchJson: async (url, init) => {
        if (deadline.aborted || state.fetches >= MAX_FETCHES_PER_COMPARISON) return null;
        state.fetches++;
        try {
          assertSafeWebhookUrl(url);
          if (!PROVIDER_HOSTS.has(new URL(url).hostname)) return null;
          if (!(await deps.budget("entity_image_provider", providerCap)).allowed || deadline.aborted) return null;
          const response = await deps.fetchImpl(url, {
            headers: { "User-Agent": "SideBy/1.0 (+https://sideby.ink)", Accept: "application/json", ...init?.headers },
            redirect: "error",
            signal: AbortSignal.any([deadline, AbortSignal.timeout(5000)]),
          });
          if (!response.ok) return null;
          const text = await response.text();
          return text.length > 512_000 ? null : JSON.parse(text);
        } catch {
          return null;
        }
      },
    };

    const generate: SelectionDeps["generate"] = async (messages) => {
      if (!deps.generate && !MODELS.some((model) => deps.env(model.keyName)?.trim())) throw new Error("No model configured.");
      if (state.modelCalls >= MAX_MODEL_CALLS_PER_COMPARISON) throw new Error("Per-comparison model budget exhausted.");
      state.modelCalls++;
      const budget = await deps.budget("entity_image_model", modelCap);
      if (!budget.allowed || deadline.aborted) throw new Error("Daily image model cap reached.");
      return (deps.generate ?? defaultGenerate(deps.env, deadline))(messages);
    };

    const resolveOne = async (entity: ImageEntity): Promise<EntityImage[]> => {
      const cacheKey = entityImageCacheKey(entity, max);
      const cached = await deps.cacheGet(cacheKey).catch(() => null);
      if (cached && typeof cached === "object" && "images" in cached) return readEntityImages((cached as { images: unknown }).images, max);

      const candidates: ImageCandidate[] = pageCandidates(input.pages ?? [], entity);
      const generic = stockAllowedFor(entity.type, entity.category);
      const search = async (provider: ImageProvider) => {
        if (provider.kind === "stock" && (!generic || !provider.isConfigured())) return;
        if (!provider.isConfigured() || deadline.aborted) return;
        if (!(await deps.budget("entity_image_provider_admission", providerCap)).allowed) return;
        state.providerSearches++;
        try {
          candidates.push(...(await provider.search(entity, ctx)));
        } catch (error) {
          logger.warn("Entity image provider failed", { provider: provider.name, error: error instanceof Error ? error.message : "error" });
        }
      };
      const [deferred, immediate] = [deps.providers.filter((provider) => provider.name === "Openverse"), deps.providers.filter((provider) => provider.name !== "Openverse")];
      await Promise.all(immediate.map(search));
      if (candidates.filter((candidate) => candidate.origin !== "stock").length < 4) await Promise.all(deferred.map(search));

      const selection = await selectImages(entity, candidates, max, { generate });
      if (deadline.aborted) return [];
      const images: EntityImage[] = [];
      const fetchedAt = deps.now().toISOString();
      for (const pick of selection.picks) {
        if (!structurallyValid(pick)) continue;
        if (state.fetches >= MAX_FETCHES_PER_COMPARISON || deadline.aborted) break;
        const probe = await deps.probe(pick.url, {
          signal: deadline,
          beforeFetch: () => {
            if (deadline.aborted || state.fetches >= MAX_FETCHES_PER_COMPARISON) return false;
            state.fetches++;
            return true;
          },
        }).catch((): ProbeResult => ({ ok: false, reason: "error" }));
        if (!probe.ok || deadline.aborted) continue;
        const size = { width: probe.width, height: probe.height };
        if (images.length === 0 && pick.role === "logo") continue;
        images.push(toEntityImage(entity.name, pick, fetchedAt, size));
        if (pick.trackUrl && state.fetches < MAX_FETCHES_PER_COMPARISON) {
          const key = deps.env("UNSPLASH_ACCESS_KEY")?.trim();
          if (key && pick.trackUrl.startsWith("https://api.unsplash.com/")) {
            void ctx.fetchJson(pick.trackUrl, { headers: { Authorization: `Client-ID ${key}` } }).catch(() => null);
          }
        }
      }
      if (!deadline.aborted) await deps.cacheSet(cacheKey, { images }, images.length > 0 ? CACHE_TTL_FOUND : CACHE_TTL_NONE).catch(() => undefined);
      return images;
    };

    const settled = await Promise.race([
      Promise.allSettled(input.entities.map(resolveOne)),
      new Promise<null>((resolve) => deadline.addEventListener("abort", () => resolve(null), { once: true })),
    ]);
    if (!settled) {
      logger.warn("Entity image stage hit its deadline", { fetches: state.fetches });
      return empty;
    }
    const out = settled.map((result) => (result.status === "fulfilled" ? result.value : []));
    logger.info("Entity images resolved", {
      counts: out.map((images) => images.length),
      fetches: state.fetches,
      modelCalls: state.modelCalls,
      providerSearches: state.providerSearches,
    });
    return out;
  } catch (error) {
    logger.warn("Entity image stage failed", { error: error instanceof Error ? error.message : "error" });
    return empty;
  }
}
