import { describe, expect, it, vi } from "vitest";

/**
 * PDF hardening for untrusted uploads: pdf.js must run with
 * isEvalSupported:false, and a PDF over MAX_PDF_PAGES is refused before any
 * page is parsed. Uses the real pdf-parse; the runtime loader is wrapped only
 * to observe constructor options and getText calls.
 */
const observed = vi.hoisted(() => ({ options: [] as Array<Record<string, unknown>>, getTextCalls: 0 }));

vi.mock("../pdf-runtime.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../pdf-runtime.js")>();
  return {
    ...original,
    loadPdfParse: async () => {
      const { PDFParse } = await original.loadPdfParse();
      class ObservedPDFParse extends PDFParse {
        constructor(options: ConstructorParameters<typeof PDFParse>[0]) {
          observed.options.push({ ...options, data: undefined });
          super(options);
        }
        override async getText(...args: Parameters<InstanceType<typeof PDFParse>["getText"]>) {
          observed.getTextCalls += 1;
          return super.getText(...args);
        }
      }
      return { PDFParse: ObservedPDFParse } as unknown as Awaited<ReturnType<typeof original.loadPdfParse>>;
    },
  };
});

import { extractTextFromKnowledgeFile, KnowledgeProcessingError, MAX_PDF_PAGES } from "../knowledge-processing.js";

/** Valid PDF with `pages` pages, each with one Helvetica text line. */
function buildPdf(pages: number, text: string): Buffer {
  const objects: string[] = [];
  const pageIds: number[] = [];
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  for (let page = 0; page < pages; page += 1) {
    const stream = `BT /F1 12 Tf 72 720 Td (${text} page ${page + 1}) Tj ET`;
    const pageId = objects.length + 1;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${pageId + 1} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    pageIds.push(pageId);
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages} >>`;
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

describe("PDF hardening", () => {
  it("parses with isEvalSupported:false and extracts a normal PDF", async () => {
    observed.options.length = 0;
    const text = await extractTextFromKnowledgeFile(buildPdf(3, "Quarterly revenue grew in every region we track"), "pdf");
    expect(text).toContain("Quarterly revenue grew");
    expect(text).toContain("page 3");
    expect(observed.options.at(-1)).toMatchObject({ isEvalSupported: false });
  });

  it(`refuses a PDF over ${MAX_PDF_PAGES} pages with a clear 422 before parsing any page`, async () => {
    observed.getTextCalls = 0;
    const error = await extractTextFromKnowledgeFile(buildPdf(MAX_PDF_PAGES + 1, "Long document text line"), "pdf").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KnowledgeProcessingError);
    expect((error as KnowledgeProcessingError).statusCode).toBe(422);
    expect((error as Error).message).toMatch(new RegExp(`at most ${MAX_PDF_PAGES} pages`));
    expect(observed.getTextCalls).toBe(0);
  });

  it(`accepts exactly ${MAX_PDF_PAGES} pages`, async () => {
    const text = await extractTextFromKnowledgeFile(buildPdf(MAX_PDF_PAGES, "Boundary document text line"), "pdf");
    expect(text).toContain(`page ${MAX_PDF_PAGES}`);
  });
});
