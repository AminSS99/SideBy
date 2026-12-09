import type { ImageCandidate, ImageContext } from "../types.js";

export const ctxFor = (responses: Record<string, unknown>): ImageContext & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    now: () => new Date("2026-12-09T00:00:00Z"),
    signal: new AbortController().signal,
    fetchJson: async (url) => {
      calls.push(url);
      const key = Object.keys(responses).find((candidate) => url.includes(candidate));
      return key ? responses[key] : null;
    },
  };
};

export const candidate = (overrides: Partial<ImageCandidate> = {}): ImageCandidate => ({
  url: "https://upload.wikimedia.org/a.jpg",
  title: "IPhone 16 Ultramarine.jpg",
  role: "product",
  origin: "commons",
  source: "Wikimedia Commons",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:A.jpg",
  width: 3000,
  height: 4000,
  license: "CC BY-SA 4.0",
  verified: true,
  ...overrides,
});

export const fileInfo = (title: string, extra: Record<string, unknown> = {}, license = "CC BY-SA 4.0", mime = "image/jpeg") => ({
  title,
  index: 1,
  imageinfo: [
    {
      url: `https://upload.wikimedia.org/${encodeURIComponent(title)}`,
      thumburl: `https://thumb.wikimedia.org/${encodeURIComponent(title)}`,
      descriptionurl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
      width: 3024,
      height: 4032,
      size: 2_000_000,
      mime,
      extmetadata: { LicenseShortName: { value: license }, Artist: { value: '<a href="//x">Jane Doe</a>' } },
      ...extra,
    },
  ],
});
