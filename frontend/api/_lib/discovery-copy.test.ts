import { describe, expect, it } from "vitest";
import {
  COPY_LIMITS,
  DISCOVERY_COPY,
  DISCOVERY_KINDS,
  formatGap,
  pickVariant,
  renderDiscoveryCopy,
  variantCount,
} from "./discovery-copy.js";
import type { EngagementLocale } from "./engagement-planner.js";

const LOCALES: EngagementLocale[] = ["en", "ru", "az"];
const TYPICAL = { a: "Pixel 9", b: "Galaxy S25", mid: "iPhone 16", n: 12, days: 128, gap: "1,8", votes: 24 };
const EXTREME = {
  a: "Samsung Galaxy S25 Ultra 512GB Titanium Silver",
  b: "Apple iPhone 16 Pro Max 1TB Desert Titanium",
  mid: "Google Pixel 9 Pro XL Obsidian Edition",
  n: 100,
  days: 365,
  gap: "3,0",
  votes: 9999,
};
const MOJIBAKE = /[�]|Ð|Ñ|Ã|Â/;

describe("discovery copy", () => {
  it("has at least three variants per kind in every language", () => {
    for (const locale of LOCALES) {
      for (const kind of DISCOVERY_KINDS) {
        expect(variantCount(locale, kind), `${locale}/${kind}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("keeps title ≤45, body ≤110, cta ≤24 for typical and extreme names without truncating typical ones", () => {
    for (const locale of LOCALES) {
      for (const kind of DISCOVERY_KINDS) {
        for (let variant = 0; variant < variantCount(locale, kind); variant += 1) {
          const label = `${locale}/${kind}/${variant}`;
          const typical = renderDiscoveryCopy(locale, kind, variant, TYPICAL);
          expect(typical.title.length, label).toBeLessThanOrEqual(COPY_LIMITS.title);
          expect(typical.body.length, label).toBeLessThanOrEqual(COPY_LIMITS.body);
          expect(typical.cta.length, label).toBeLessThanOrEqual(COPY_LIMITS.cta);
          expect(typical.title, `${label} title truncated`).not.toContain("…");
          expect(typical.body, `${label} body truncated`).not.toContain("…");

          const extreme = renderDiscoveryCopy(locale, kind, variant, EXTREME);
          expect(extreme.title.length, label).toBeLessThanOrEqual(COPY_LIMITS.title);
          expect(extreme.body.length, label).toBeLessThanOrEqual(COPY_LIMITS.body);
        }
      }
    }
  });

  it("names the actual comparison and leaves no placeholder behind", () => {
    for (const locale of LOCALES) {
      for (const kind of DISCOVERY_KINDS) {
        for (let variant = 0; variant < variantCount(locale, kind); variant += 1) {
          const { title, body, cta } = renderDiscoveryCopy(locale, kind, variant, TYPICAL);
          expect(`${title}${body}${cta}`, `${locale}/${kind}/${variant}`).not.toMatch(/[{}]/);
          expect(`${title} ${body}`, `${locale}/${kind}/${variant}`).toMatch(/Pixel 9|Galaxy S25|iPhone 16/);
        }
      }
    }
  });

  it("has no mojibake, doubled spaces or empty strings", () => {
    for (const locale of LOCALES) {
      for (const kind of DISCOVERY_KINDS) {
        const entry = DISCOVERY_COPY[locale][kind];
        for (const text of [entry.cta, ...entry.variants.flatMap((v) => [v.title, v.body])]) {
          expect(text.trim().length).toBeGreaterThan(0);
          expect(text).not.toMatch(MOJIBAKE);
          expect(text).not.toMatch(/ {2}/);
        }
      }
    }
  });

  it("uses locale-correct alphabets", () => {
    const ruText = DISCOVERY_KINDS.flatMap((kind) => DISCOVERY_COPY.ru[kind].variants.map((v) => v.title + v.body)).join("");
    const azText = DISCOVERY_KINDS.flatMap((kind) => DISCOVERY_COPY.az[kind].variants.map((v) => v.title + v.body)).join("");
    expect(ruText).toMatch(/[А-Яа-я]/);
    expect(azText).toMatch(/[əğıöüşçƏĞİÖÜŞÇ]/);
  });

  it("never repeats the same variant back to back, for every kind and language", () => {
    for (const locale of LOCALES) {
      for (const kind of DISCOVERY_KINDS) {
        let last: number | null = null;
        let seed = 7;
        const rng = () => {
          seed = (seed * 16807) % 2147483647;
          return seed / 2147483647;
        };
        for (let i = 0; i < 60; i += 1) {
          const next = pickVariant(locale, kind, last, rng);
          expect(next).not.toBe(last);
          last = next;
        }
      }
    }
  });

  it("also avoids the last variant shown for any kind when a choice remains", () => {
    for (let roll = 0; roll < 1; roll += 0.1) {
      const picked = pickVariant("en", "close_call", 0, () => roll, 1);
      expect(picked).toBe(2);
    }
  });

  it("formats the score gap with the locale's decimal separator", () => {
    expect(formatGap(1.84, "en")).toBe("1.8");
    expect(formatGap(1.84, "ru")).toBe("1,8");
    expect(formatGap(1.84, "az")).toBe("1,8");
  });
});
