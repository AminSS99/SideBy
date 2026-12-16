/**
 * Pure scale conversions between Classic decision weights (`0..2`, default `1`)
 * and Canonical handoff / iOS / Adaptive Canvas weights (`0..5`, default `3`).
 */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round1 = (value: number) => Number(value.toFixed(1));

export function classicWeightToCanonical(weight: number): number {
  if (!Number.isFinite(weight)) return 3;
  const w = clamp(weight, 0, 2);
  const canonical = w <= 1 ? w * 3 : 3 + (w - 1) * 2;
  return round1(clamp(canonical, 0, 5));
}

export function canonicalWeightToClassic(weight: number): number {
  if (!Number.isFinite(weight)) return 1;
  const w = clamp(weight, 0, 5);
  const classic = w <= 3 ? w / 3 : 1 + (w - 3) / 2;
  return round1(clamp(classic, 0, 2));
}

export function clampCanonicalWeights(weights: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [subject, val] of Object.entries(weights)) {
    if (typeof val === "number" && Number.isFinite(val)) {
      out[subject] = round1(clamp(val, 0, 5));
    }
  }
  return out;
}

export function classicMapToCanonical(weights: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [subject, val] of Object.entries(weights)) {
    if (typeof val === "number" && Number.isFinite(val)) {
      out[subject] = classicWeightToCanonical(val);
    }
  }
  return out;
}

export function canonicalMapToClassic(weights: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [subject, val] of Object.entries(weights)) {
    if (typeof val === "number" && Number.isFinite(val)) {
      out[subject] = canonicalWeightToClassic(val);
    }
  }
  return out;
}
