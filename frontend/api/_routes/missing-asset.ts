/**
 * Answers a request for a build asset that is not deployed. `vercel.json` marks
 * everything under /assets as immutable, and that header would otherwise stay on
 * the 404: a browser could keep a chunk "missing" for a year, rollbacks included.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";

export default function handler(_request: VercelRequest, response: VercelResponse) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  return response.status(404).send("Not found");
}
