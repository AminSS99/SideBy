import { assertSafePublicUrl } from "../webhook-url.js";
import type { ImageCandidate } from "./types.js";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MIN_WIDTH = 400;
export const MIN_HEIGHT = 300;
export const MAX_REDIRECTS = 3;
const PROBE_TIMEOUT_MS = 5000;
const PROBE_BYTES = 64 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export type ProbeFetch = (url: string, init: RequestInit) => Promise<Response>;

export type ProbeResult = { ok: true; width?: number; height?: number } | { ok: false; reason: string };

/** Static shape checks that never touch the network. */
export function structurallyValid(candidate: Pick<ImageCandidate, "url" | "sourceUrl" | "width" | "height">): boolean {
  let parsed: URL;
  try {
    parsed = new URL(candidate.url);
    new URL(candidate.sourceUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) return false;
  if (/\.(svg|gif)(\?|$)/i.test(parsed.pathname)) return false;
  if (!/^https:\/\//.test(candidate.sourceUrl)) return false;
  if (candidate.width && candidate.height && (candidate.width < MIN_WIDTH || candidate.height < MIN_HEIGHT)) return false;
  return true;
}

export function readImageSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length > 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
      }
      offset += 2 + view.getUint16(offset + 2);
    }
    return null;
  }
  if (bytes.length > 30 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    if (chunk === "VP8 ") return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    if (chunk === "VP8L") {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") {
      return { width: (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1, height: (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1 };
    }
  }
  return null;
}

async function readCapped(response: Response, limit: number): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array(await response.arrayBuffer()).slice(0, limit);
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < limit) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
  }
  void reader.cancel().catch(() => undefined);
  const out = new Uint8Array(Math.min(total, limit));
  let at = 0;
  for (const chunk of chunks) {
    const room = out.length - at;
    if (room <= 0) break;
    out.set(chunk.subarray(0, room), at);
    at += Math.min(chunk.length, room);
  }
  return out;
}

/**
 * Network probe for an untrusted image URL: SSRF check on every hop (DNS included), manual redirects (max 3),
 * ranged GET with a hard timeout, image content-type allow-list, size cap and dimension floor.
 */
export async function probeImage(
  url: string,
  options: { fetchImpl?: ProbeFetch; assertPublic?: (url: string) => Promise<void>; signal?: AbortSignal; beforeFetch?: () => boolean } = {},
): Promise<ProbeResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const assertPublic = options.assertPublic ?? assertSafePublicUrl;
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    try {
      const parsed = new URL(current);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error("https only");
      await assertPublic(current);
    } catch {
      return { ok: false, reason: "unsafe_url" };
    }
    let response: Response;
    try {
      if (options.signal?.aborted || options.beforeFetch?.() === false) return { ok: false, reason: "budget" };
      response = await fetchImpl(current, {
        method: "GET",
        redirect: "manual",
        headers: { Range: `bytes=0-${PROBE_BYTES - 1}`, Accept: "image/jpeg,image/png,image/webp,image/avif" },
        signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)]) : AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
    } catch {
      return { ok: false, reason: "network" };
    }
    if (response.status >= 300 && response.status < 400) {
      void response.body?.cancel().catch(() => undefined);
      const location = response.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) return { ok: false, reason: "redirects" };
      try {
        current = new URL(location, current).toString();
      } catch {
        return { ok: false, reason: "redirects" };
      }
      continue;
    }
    if (response.status !== 200 && response.status !== 206) {
      void response.body?.cancel().catch(() => undefined);
      return { ok: false, reason: `status_${response.status}` };
    }
    const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_TYPES.has(type)) {
      void response.body?.cancel().catch(() => undefined);
      return { ok: false, reason: "content_type" };
    }
    const range = response.headers.get("content-range");
    const total = range ? Number(range.split("/")[1]) : Number(response.headers.get("content-length") ?? NaN);
    if (!Number.isSafeInteger(total) || total <= 0 || total > MAX_IMAGE_BYTES) {
      void response.body?.cancel().catch(() => undefined);
      return { ok: false, reason: Number.isFinite(total) && total > MAX_IMAGE_BYTES ? "too_large" : "unknown_size" };
    }
    const head = await readCapped(response, PROBE_BYTES).catch(() => null);
    if (!head) return { ok: false, reason: "network" };
    const size = readImageSize(head);
    if (size && (size.width < MIN_WIDTH || size.height < MIN_HEIGHT)) return { ok: false, reason: "too_small" };
    return { ok: true, ...(size ?? {}) };
  }
  return { ok: false, reason: "redirects" };
}
