import { describe, expect, it } from "vitest";
import { _AffineDOMMatrixForTests as M, installPdfNodePolyfills } from "../pdf-runtime.js";

describe("AffineDOMMatrix fallback", () => {
  it("defaults to identity and accepts a 6-value init", () => {
    expect(new M().isIdentity).toBe(true);
    const m = new M([2, 0, 0, 3, 5, 7]);
    expect([m.a, m.b, m.c, m.d, m.e, m.f]).toEqual([2, 0, 0, 3, 5, 7]);
    expect([m.m11, m.m22, m.m41, m.m42]).toEqual([2, 3, 5, 7]);
  });

  it("composes translate and scale like DOMMatrix", () => {
    const p = new M().translate(10, 20).scale(2, 3).transformPoint({ x: 1, y: 1 });
    expect(p).toMatchObject({ x: 12, y: 23 });
  });

  it("inverts a matrix", () => {
    const m = new M([2, 0, 0, 4, 6, 8]);
    const back = m.multiply(m.inverse());
    expect(back.isIdentity).toBe(true);
  });

  it("pre-multiplies in the right order", () => {
    const m = new M().translate(5, 0).preMultiplySelf(new M([2, 0, 0, 2, 0, 0]));
    expect(m.transformPoint({ x: 1, y: 0 })).toMatchObject({ x: 12, y: 0 });
  });

  it("installs only when the runtime has no DOMMatrix", () => {
    const withNative = { DOMMatrix: class Native {} } as unknown as typeof globalThis;
    expect(installPdfNodePolyfills(withNative)).toBe(false);
    const without = {} as typeof globalThis;
    expect(installPdfNodePolyfills(without)).toBe(true);
    expect((without as unknown as { DOMMatrix: unknown }).DOMMatrix).toBe(M);
  });
});
