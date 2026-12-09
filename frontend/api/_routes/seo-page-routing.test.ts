import { readFileSync } from "node:fs";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/db/index.js", () => ({
  createDbClient: vi.fn(() => { throw new Error("Static pages must not query the database"); }),
}));

import handler from "./seo/page.js";

describe("crawler rewrite and catch-all route parameter separation", () => {
  it("reserves path for API dispatch and uses pagePath for the public URL", () => {
    const config = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
    const rewrite = config.rewrites.find((item: { destination: string }) => item.destination.startsWith("/api/seo/page?"));
    expect(rewrite.destination).toBe("/api/seo/page?pagePath=/$1");
  });

  it("renders the requested public page when Vercel supplies catch-all path segments", async () => {
    let html = "";
    const response = {
      setHeader: vi.fn(),
      status: vi.fn().mockReturnThis(),
      send: vi.fn((body: string) => { html = body; }),
    };
    await handler({
      method: "GET",
      query: { path: ["seo", "page"], pagePath: "/features" },
    } as unknown as VercelRequest, response as unknown as VercelResponse);
    expect(response.status).toHaveBeenCalledWith(200);
    expect(html).toContain('<link rel="canonical" href="https://sideby.ink/features"');
    expect(html).toContain("<h1>Source-Backed Research Features</h1>");
  });
});
