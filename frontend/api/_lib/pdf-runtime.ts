/**
 * Server-safe PDF text extraction runtime.
 *
 * pdfjs-dist (via pdf-parse) evaluates `new DOMMatrix()` while its module
 * loads. In Node it first tries to polyfill DOMMatrix from the native
 * `@napi-rs/canvas` package; on Vercel that native binary does not load, so the
 * module threw "ReferenceError: DOMMatrix is not defined" (SIDEBY-3) and took
 * down every knowledge route that imported it, including plain document lists
 * (SIDEBY-9).
 *
 * Text extraction never renders to a canvas, so a small 2D affine DOMMatrix is
 * enough. It is installed only when the runtime has none, and pdf-parse is
 * loaded lazily so routes that never parse a PDF never load pdfjs at all.
 */

type MatrixInit = ArrayLike<number> | undefined;

class AffineDOMMatrix {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;
  readonly is2D = true;

  constructor(init?: MatrixInit) {
    if (init && init.length >= 6) {
      [this.a, this.b, this.c, this.d, this.e, this.f] = Array.from(init).slice(0, 6).map(Number);
    }
  }

  get m11() { return this.a; }
  get m12() { return this.b; }
  get m21() { return this.c; }
  get m22() { return this.d; }
  get m41() { return this.e; }
  get m42() { return this.f; }
  get isIdentity() {
    return this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0;
  }

  private set6(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.a = a; this.b = b; this.c = c; this.d = d; this.e = e; this.f = f;
    return this;
  }

  /** this = this × other */
  multiplySelf(other: Partial<AffineDOMMatrix> = {}) {
    const o = new AffineDOMMatrix([other.a ?? 1, other.b ?? 0, other.c ?? 0, other.d ?? 1, other.e ?? 0, other.f ?? 0]);
    return this.set6(
      this.a * o.a + this.c * o.b,
      this.b * o.a + this.d * o.b,
      this.a * o.c + this.c * o.d,
      this.b * o.c + this.d * o.d,
      this.a * o.e + this.c * o.f + this.e,
      this.b * o.e + this.d * o.f + this.f,
    );
  }

  /** this = other × this */
  preMultiplySelf(other: Partial<AffineDOMMatrix> = {}) {
    const o = new AffineDOMMatrix([other.a ?? 1, other.b ?? 0, other.c ?? 0, other.d ?? 1, other.e ?? 0, other.f ?? 0]);
    const current = new AffineDOMMatrix([this.a, this.b, this.c, this.d, this.e, this.f]);
    return this.set6(o.a, o.b, o.c, o.d, o.e, o.f).multiplySelf(current);
  }

  multiply(other?: Partial<AffineDOMMatrix>) {
    return new AffineDOMMatrix([this.a, this.b, this.c, this.d, this.e, this.f]).multiplySelf(other);
  }

  translateSelf(tx = 0, ty = 0) {
    return this.multiplySelf({ a: 1, b: 0, c: 0, d: 1, e: tx, f: ty });
  }

  translate(tx = 0, ty = 0) {
    return this.multiply({ a: 1, b: 0, c: 0, d: 1, e: tx, f: ty });
  }

  scaleSelf(sx = 1, sy = sx) {
    return this.multiplySelf({ a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });
  }

  scale(sx = 1, sy = sx) {
    return this.multiply({ a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });
  }

  invertSelf() {
    const det = this.a * this.d - this.b * this.c;
    if (!det) return this.set6(NaN, NaN, NaN, NaN, NaN, NaN);
    return this.set6(
      this.d / det,
      -this.b / det,
      -this.c / det,
      this.a / det,
      (this.c * this.f - this.d * this.e) / det,
      (this.b * this.e - this.a * this.f) / det,
    );
  }

  inverse() {
    return new AffineDOMMatrix([this.a, this.b, this.c, this.d, this.e, this.f]).invertSelf();
  }

  transformPoint(point: { x?: number; y?: number } = {}) {
    const x = point.x ?? 0;
    const y = point.y ?? 0;
    return { x: this.a * x + this.c * y + this.e, y: this.b * x + this.d * y + this.f, z: 0, w: 1 };
  }
}

/** Installs the DOMMatrix fallback when the runtime has none. Returns whether it installed one. */
export function installPdfNodePolyfills(target: typeof globalThis = globalThis): boolean {
  const scope = target as unknown as { DOMMatrix?: unknown };
  if (typeof scope.DOMMatrix === "function") return false;
  scope.DOMMatrix = AffineDOMMatrix;
  return true;
}

type PdfParseModule = typeof import("pdf-parse");
let pdfParseModule: Promise<PdfParseModule> | null = null;

/** Loads pdf-parse on first use, after the DOMMatrix fallback is in place. */
export function loadPdfParse(): Promise<PdfParseModule> {
  if (!pdfParseModule) {
    installPdfNodePolyfills();
    pdfParseModule = import("pdf-parse").catch((error: unknown) => {
      pdfParseModule = null;
      throw error;
    });
  }
  return pdfParseModule;
}

export { AffineDOMMatrix as _AffineDOMMatrixForTests };
