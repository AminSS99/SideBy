/**
 * GET /api/logos?name=… — the verified logo of any option, as an image.
 * Known logos are served to anyone; working out a new one is capped.
 */
import { createHash } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { serverEnv } from "../_lib/env.js";
import { logger } from "../_lib/log.js";
import { findOfficialDomain, identifyLogo, inspectLogo } from "../_lib/logo-models.js";
import { defaultPublicCheck, logoKey, normalizeLogoName, resolveLogo, type LogoRecord } from "../_lib/logo-resolver.js";
import { configuredQuota } from "../_lib/plan-limits.js";
import { checkGlobalDailyBudget } from "../_lib/rate-limit.js";
import { redisGet, redisSet } from "../_lib/redis.js";
import { getClientIp } from "../_lib/route-guard.js";

const WEEK = 7 * 24 * 3600;
const DAY = 24 * 3600;
const pending = new Map<string, Promise<LogoRecord | null>>();

const blobPath = (key: string) => `logos/v1/${key}.json`;

/** Blob keeps a verified logo for good; Redis covers the week and remembers misses. */
async function readStored(key: string): Promise<{ logo: LogoRecord | null } | null> {
  const cached = await redisGet<{ logo: LogoRecord | null }>(`logo:v1:${key}`);
  if (cached) return cached;
  if (!serverEnv.blobReadWriteToken) return null;
  try {
    const { get } = await import("@vercel/blob");
    const blob = await get(blobPath(key), { access: "private", token: serverEnv.blobReadWriteToken });
    if (!blob?.stream) return null;
    const logo = (await new Response(blob.stream).json()) as LogoRecord;
    await redisSet(`logo:v1:${key}`, { logo }, WEEK);
    return { logo };
  } catch {
    return null;
  }
}

async function store(key: string, logo: LogoRecord | null) {
  // One that no model has looked at is kept for a day, so it gets checked later.
  const lasting = logo?.verifiedBy === "vision";
  await redisSet(`logo:v1:${key}`, { logo }, lasting ? WEEK : DAY);
  if (!lasting || !serverEnv.blobReadWriteToken) return;
  try {
    const { put } = await import("@vercel/blob");
    await put(blobPath(key), JSON.stringify(logo), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      token: serverEnv.blobReadWriteToken,
    });
  } catch (error) {
    logger.warn("Logo could not be saved", { error: error instanceof Error ? error.message : "unknown" });
  }
}

async function mayResolve(request: VercelRequest) {
  const visitor = createHash("sha256").update(getClientIp(request) ?? "unknown").digest("hex").slice(0, 24);
  const mine = await checkGlobalDailyBudget(`logo-visitor:${visitor}`, configuredQuota("LOGO_RESOLVES_PER_VISITOR_PER_DAY", 80));
  if (!mine.allowed) return false;
  return (await checkGlobalDailyBudget("logo-resolve", configuredQuota("LOGO_RESOLVES_PER_DAY", 600))).allowed;
}

function send(response: VercelResponse, logo: LogoRecord | null) {
  if (!logo) {
    response.setHeader("Cache-Control", "public, max-age=600, s-maxage=3600");
    return response.status(404).end();
  }
  response.setHeader("Content-Type", logo.type);
  response.setHeader("Cache-Control", "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  response.setHeader("X-Logo-Source", logo.source);
  response.setHeader("X-Logo-Verified-By", logo.verifiedBy);
  return response.status(200).send(Buffer.from(logo.data, "base64"));
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).end();
  }
  const name = normalizeLogoName(request.query.name);
  if (!name) return response.status(400).end();
  const other = normalizeLogoName(request.query.with) ?? undefined;
  const key = logoKey(other ? `${name}\n${other}` : name);

  const stored = await readStored(key);
  if (stored) return send(response, stored.logo);

  let work = pending.get(key);
  if (!work) {
    if (!(await mayResolve(request))) {
      response.setHeader("Cache-Control", "no-store");
      return response.status(429).end();
    }
    let brandKey = "";
    work = resolveLogo(name, {
      identify: identifyLogo,
      known: async (identity) => {
        brandKey = logoKey(`brand\n${identity.name}\n${identity.domain ?? ""}`);
        return (await readStored(brandKey))?.logo ?? null;
      },
      look: inspectLogo,
      findDomain: findOfficialDomain,
      fetchImpl: fetch,
      assertPublic: defaultPublicCheck,
    }, other)
      .then(async (logo) => {
        await Promise.all([
          store(key, logo),
          logo && brandKey ? store(brandKey, logo) : Promise.resolve(),
        ]);
        return logo;
      })
      .finally(() => pending.delete(key));
    pending.set(key, work);
  }
  try {
    return send(response, await work);
  } catch (error) {
    // A model outage is not proof there is no logo, so nothing is remembered.
    logger.warn("Logo resolution failed", { error: error instanceof Error ? error.message : "unknown" });
    response.setHeader("Cache-Control", "no-store");
    return response.status(503).end();
  }
}
