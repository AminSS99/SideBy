import { describe, expect, it, vi } from "vitest";

/**
 * SIDEBY-9: GET /api/knowledge/documents returned 500 because the route's
 * module graph eagerly evaluated pdfjs. Simulate pdfjs failing at load time:
 * the knowledge module, TXT and CSV handling must keep working, and only an
 * actual PDF parse may surface the failure.
 */
const pdfLoads = vi.hoisted(() => ({ count: 0 }));
vi.mock("pdf-parse", () => {
  pdfLoads.count += 1;
  throw new ReferenceError("DOMMatrix is not defined");
});

describe("knowledge processing loads pdf-parse lazily", () => {
  it("imports and handles TXT/CSV without evaluating pdf-parse", async () => {
    const mod = await import("../knowledge-processing.js");
    const txt = await mod.extractTextFromKnowledgeFile(Buffer.from("Plain notes about SideBy uploads."), "txt");
    const csv = await mod.extractTextFromKnowledgeFile(Buffer.from("name,score\nalpha,1\n"), "csv");

    expect(txt).toContain("Plain notes");
    expect(csv).toContain("alpha");
    expect(pdfLoads.count).toBe(0);
  });

  it("surfaces a PDF runtime failure only when a PDF is parsed", async () => {
    const mod = await import("../knowledge-processing.js");
    await expect(mod.extractTextFromKnowledgeFile(Buffer.from("%PDF-1.4"), "pdf")).rejects.toThrow();
  });
});
