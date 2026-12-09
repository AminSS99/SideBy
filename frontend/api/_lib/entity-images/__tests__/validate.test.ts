import { describe, expect, it, vi } from "vitest";
import { assertSafeWebhookUrl } from "../../webhook-url.js";
import { MAX_REDIRECTS, probeImage, readImageSize, structurallyValid } from "../validate.js";

const pngHeader = (width: number, height: number) => {
  const bytes = new Uint8Array(32);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
};

const imageResponse = (body: Uint8Array, headers: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers: { "content-type": "image/png", "content-length": String(body.length), ...headers } });

const allowAll = async () => undefined;
const syntaxOnly = async (url: string) => assertSafeWebhookUrl(url);

describe("structurallyValid", () => {
  const base = { sourceUrl: "https://example.com/page" };
  it("accepts https raster images and enforces the dimension floor when known", () => {
    expect(structurallyValid({ ...base, url: "https://img.example.com/a.jpg", width: 800, height: 600 })).toBe(true);
    expect(structurallyValid({ ...base, url: "https://img.example.com/a.jpg", width: 200, height: 600 })).toBe(false);
    expect(structurallyValid({ ...base, url: "https://img.example.com/a.jpg" })).toBe(true);
  });
  it("rejects http, data:, credentials, SVG and GIF", () => {
    for (const url of ["http://img.example.com/a.jpg", "data:image/png;base64,AAAA", "https://u:p@img.example.com/a.jpg", "https://img.example.com/a.svg", "https://img.example.com/a.gif", "not a url", "javascript:alert(1)"]) {
      expect(structurallyValid({ ...base, url })).toBe(false);
    }
  });
});

describe("readImageSize", () => {
  it("reads PNG dimensions", () => {
    expect(readImageSize(pngHeader(1200, 800))).toEqual({ width: 1200, height: 800 });
  });
  it("returns null for unknown formats", () => {
    expect(readImageSize(new Uint8Array(40))).toBeNull();
  });
});

describe("probeImage", () => {
  it("accepts a safe image and reports its size", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => imageResponse(pngHeader(1200, 800), { "content-range": "bytes 0-31/200000" }, 206));
    expect(await probeImage("https://img.example.com/a.png", { fetchImpl, assertPublic: allowAll })).toEqual({ ok: true, width: 1200, height: 800 });
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("rejects non-image content types", async () => {
    const fetchImpl = async () => new Response("<html></html>", { headers: { "content-type": "text/html" } });
    expect(await probeImage("https://img.example.com/a", { fetchImpl, assertPublic: allowAll })).toEqual({ ok: false, reason: "content_type" });
  });

  it("rejects SVG served as an image type", async () => {
    const fetchImpl = async () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } });
    expect(await probeImage("https://img.example.com/a", { fetchImpl, assertPublic: allowAll })).toEqual({ ok: false, reason: "content_type" });
  });

  it("rejects oversized files by content-range or content-length", async () => {
    const big = async () => imageResponse(pngHeader(1200, 800), { "content-range": `bytes 0-31/${6 * 1024 * 1024}` }, 206);
    expect(await probeImage("https://img.example.com/a.png", { fetchImpl: big, assertPublic: allowAll })).toEqual({ ok: false, reason: "too_large" });
  });

  it("rejects an image whose total size cannot be established", async () => {
    const unknown = async () => new Response(pngHeader(1200, 800), { headers: { "content-type": "image/png" } });
    expect(await probeImage("https://img.example.com/a.png", { fetchImpl: unknown, assertPublic: allowAll })).toEqual({ ok: false, reason: "unknown_size" });
  });

  it("reserves every redirect request and stops before dispatch when exhausted", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://img.example.com/b.png" } }));
    let remaining = 1;
    const result = await probeImage("https://img.example.com/a.png", { fetchImpl, assertPublic: allowAll, beforeFetch: () => remaining-- > 0 });
    expect(result).toEqual({ ok: false, reason: "budget" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("never fetches once the stage has been canceled", async () => {
    const fetchImpl = vi.fn();
    const signal = AbortSignal.abort();
    expect(await probeImage("https://img.example.com/a.png", { fetchImpl, assertPublic: allowAll, signal })).toEqual({ ok: false, reason: "budget" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects images below the minimum dimensions", async () => {
    const small = async () => imageResponse(pngHeader(100, 100));
    expect(await probeImage("https://img.example.com/a.png", { fetchImpl: small, assertPublic: allowAll })).toEqual({ ok: false, reason: "too_small" });
  });

  it("rejects error statuses", async () => {
    const missing = async () => new Response("nope", { status: 404 });
    expect(await probeImage("https://img.example.com/a.png", { fetchImpl: missing, assertPublic: allowAll })).toEqual({ ok: false, reason: "status_404" });
  });

  it("follows at most three redirects", async () => {
    let calls = 0;
    const loop = async () => {
      calls++;
      return new Response(null, { status: 302, headers: { location: `https://img.example.com/${calls}.png` } });
    };
    expect(await probeImage("https://img.example.com/0.png", { fetchImpl: loop, assertPublic: allowAll })).toEqual({ ok: false, reason: "redirects" });
    expect(calls).toBe(MAX_REDIRECTS + 1);
  });

  it("re-checks every redirect hop and blocks a redirect into a private address", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }));
    const result = await probeImage("https://img.example.com/a.png", { fetchImpl, assertPublic: syntaxOnly });
    expect(result).toEqual({ ok: false, reason: "unsafe_url" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("blocks private and loopback literals before any request", async () => {
    const fetchImpl = vi.fn();
    for (const url of ["https://127.0.0.1/a.png", "https://10.0.0.5/a.png", "https://localhost/a.png", "http://example.com/a.png"]) {
      expect(await probeImage(url, { fetchImpl, assertPublic: syntaxOnly })).toEqual({ ok: false, reason: "unsafe_url" });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports network failures as a rejection, never a throw", async () => {
    const boom = async () => {
      throw new Error("ECONNRESET");
    };
    expect(await probeImage("https://img.example.com/a.png", { fetchImpl: boom, assertPublic: allowAll })).toEqual({ ok: false, reason: "network" });
  });
});
