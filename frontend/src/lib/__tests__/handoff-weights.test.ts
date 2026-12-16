import { describe, expect, it } from "vitest";
import {
  canonicalMapToClassic,
  canonicalWeightToClassic,
  clampCanonicalWeights,
  classicMapToCanonical,
  classicWeightToCanonical,
} from "../handoff-weights";

describe("Canonical 0..5 <-> Classic 0..2 handoff weight mapping", () => {
  it("maps classic anchors (0, 1, 2) cleanly to canonical (0, 3, 5) and back", () => {
    expect(classicWeightToCanonical(0)).toBe(0);
    expect(classicWeightToCanonical(1)).toBe(3);
    expect(classicWeightToCanonical(2)).toBe(5);

    expect(canonicalWeightToClassic(0)).toBe(0);
    expect(canonicalWeightToClassic(3)).toBe(1);
    expect(canonicalWeightToClassic(5)).toBe(2);
  });

  it("preserves low canvas weights (<= 2) without misinterpreting them as classic scale", () => {
    // User sets only criterion A to 1 on Adaptive Canvas (on canonical 0..5 scale)
    const canvasPayload = clampCanonicalWeights({ A: 1 });
    expect(canvasPayload).toEqual({ A: 1 });
    expect(canonicalMapToClassic(canvasPayload)).toEqual({ A: 0.3 });

    // Round-trip back from classic
    expect(classicMapToCanonical({ Performance: 1.8, Price: 0.5 })).toEqual({
      Performance: 4.6,
      Price: 1.5,
    });
  });
});
