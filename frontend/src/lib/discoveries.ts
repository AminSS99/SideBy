import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import type { Lang } from "@/i18n";

export const DISCOVERY_KINDS = [
  "facts_changed",
  "stale_refresh",
  "close_call",
  "bridge_pair",
  "public_trending",
  "saved_shortlist",
  "thin_evidence",
  "follow_up",
] as const;
export type DiscoveryKind = (typeof DISCOVERY_KINDS)[number];

export type DiscoveryEvent = "shown" | "opened" | "dismissed" | "not_interested";

export interface DiscoveryEntity {
  name: string;
  mark: string;
  hex: string;
  imageUrl: string | null;
  logoUrl: string | null;
}

export interface Discovery {
  id: string;
  kind: DiscoveryKind;
  title: string;
  body: string;
  cta: string;
  url: string;
  visual: { a: DiscoveryEntity; b: DiscoveryEntity };
  createdAt: string;
  expiresAt: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseEntity = (value: unknown): DiscoveryEntity | null => {
  if (!isRecord(value) || typeof value.name !== "string" || value.name.length === 0) return null;
  const https = (candidate: unknown) => (typeof candidate === "string" && candidate.startsWith("https://") ? candidate : null);
  return {
    name: value.name,
    mark: typeof value.mark === "string" ? value.mark.slice(0, 3) : value.name.slice(0, 2).toUpperCase(),
    hex: typeof value.hex === "string" && /^#[0-9a-f]{6}$/i.test(value.hex) ? value.hex : "#f97316",
    imageUrl: https(value.imageUrl),
    logoUrl: https(value.logoUrl),
  };
};

/** Same-origin app paths only: never an absolute URL, never protocol-relative. */
export const isSafeAppPath = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\");

export function parseDiscovery(value: unknown): Discovery | null {
  if (!isRecord(value)) return null;
  const { id, kind, title, body, cta, url, visual, createdAt, expiresAt } = value;
  if (typeof id !== "string" || typeof title !== "string" || typeof body !== "string" || typeof cta !== "string") return null;
  if (!(DISCOVERY_KINDS as readonly unknown[]).includes(kind)) return null;
  if (!isSafeAppPath(url) || !isRecord(visual)) return null;
  const a = parseEntity(visual.a);
  const b = parseEntity(visual.b);
  if (!a || !b) return null;
  return {
    id,
    kind: kind as DiscoveryKind,
    title,
    body,
    cta,
    url,
    visual: { a, b },
    createdAt: typeof createdAt === "string" ? createdAt : "",
    expiresAt: typeof expiresAt === "string" ? expiresAt : "",
  };
}

export async function fetchCurrentDiscovery(lang: Lang, signal?: AbortSignal): Promise<Discovery | null> {
  const response = await apiFetch(buildApiUrl(`/api/discoveries/current?lang=${lang}`), { signal });
  if (!response.ok) return null;
  const body = (await response.json()) as { discovery?: unknown };
  return parseDiscovery(body.discovery);
}

export async function sendDiscoveryEvent(id: string, event: DiscoveryEvent): Promise<boolean> {
  try {
    const response = await apiFetch(buildApiUrl("/api/discoveries/event"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, event }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
