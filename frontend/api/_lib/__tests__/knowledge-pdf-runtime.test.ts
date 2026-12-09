import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * SIDEBY-3 / SIDEBY-9 reproduction of the Vercel runtime: no global DOMMatrix
 * and the native `@napi-rs/canvas` package cannot load. On the old code,
 * merely importing knowledge-processing threw "DOMMatrix is not defined".
 */
const nodeRequire = createRequire(import.meta.url);
const Module = nodeRequire("module") as {
  _resolveFilename: (request: string, ...rest: unknown[]) => string;
};
const originalResolve = Module._resolveFilename;
const originalDomMatrix = (globalThis as { DOMMatrix?: unknown }).DOMMatrix;

/** Minimal one-page PDF with a Helvetica text line and a correct xref table. */
function buildPdf(text: string): Buffer {
  const escaped = text.replace(/[()\\]/g, (c) => `\\${c}`);
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

describe("PDF extraction on a runtime without DOMMatrix or @napi-rs/canvas", () => {
  beforeAll(() => {
    delete (globalThis as { DOMMatrix?: unknown }).DOMMatrix;
    Module._resolveFilename = function patched(request: string, ...rest: unknown[]) {
      if (request === "@napi-rs/canvas" || request.startsWith("@napi-rs/canvas-")) {
        throw Object.assign(new Error(`Cannot find module '${request}'`), { code: "MODULE_NOT_FOUND" });
      }
      return originalResolve.call(this, request, ...rest);
    };
  });

  afterAll(() => {
    Module._resolveFilename = originalResolve;
    if (originalDomMatrix) (globalThis as { DOMMatrix?: unknown }).DOMMatrix = originalDomMatrix;
  });

  it("loads the knowledge module and extracts PDF text", async () => {
    expect(() => nodeRequire("@napi-rs/canvas")).toThrow(/Cannot find module/);
    expect((globalThis as { DOMMatrix?: unknown }).DOMMatrix).toBeUndefined();

    const { extractTextFromKnowledgeFile } = await import("../knowledge-processing.js");
    const sentence = "SideBy knowledge base PDF extraction works without a native canvas binary.";
    const text = await extractTextFromKnowledgeFile(buildPdf(sentence), "pdf");

    expect(text).toContain("SideBy knowledge base PDF extraction works");
  }, 30_000);
});
