/**
 * Small helpers shared by the research-workspace routes so each handler
 * stays focused on authorization and data, not plumbing.
 */
import { z } from "zod";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { sendJson } from "./sideby.js";

export const queryParam = (request: VercelRequest, name: string): string | undefined => {
  const value = request.query?.[name];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" && first.length > 0 ? first : undefined;
};

export const httpError = (statusCode: number, message: string, code?: string) =>
  Object.assign(new Error(message), { statusCode, ...(code ? { code } : {}) });

const UUID = z.string().uuid();
export const isUuid = (value: unknown): value is string => UUID.safeParse(value).success;

/** Require a UUID path/query parameter or fail with 400/404 semantics. */
export const requireUuidParam = (request: VercelRequest, name: string, label = "Resource"): string => {
  const value = queryParam(request, name);
  if (!value) throw httpError(400, `${label} id is required.`);
  // A malformed id can never exist; answer 404 rather than leaking a DB error.
  if (!isUuid(value)) throw httpError(404, `${label} not found.`);
  return value;
};

/** Uniform error responses: Zod → 400 with the first issue, known status codes pass through, the rest is a sanitized 500. */
export const sendRouteError = (response: VercelResponse, error: unknown, fallback: string) => {
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    const path = issue?.path?.length ? `${issue.path.join(".")}: ` : "";
    return sendJson(response, { error: `${path}${issue?.message || "Invalid request."}` }, 400);
  }
  const status =
    error instanceof Error && "statusCode" in error && typeof (error as { statusCode: unknown }).statusCode === "number"
      ? (error as Error & { statusCode: number }).statusCode
      : 500;
  const code =
    error instanceof Error && "code" in error && typeof (error as { code: unknown }).code === "string"
      ? (error as Error & { code: string }).code
      : undefined;
  if (status >= 500) console.error(fallback, error instanceof Error ? error.message : String(error));
  return sendJson(
    response,
    { error: status < 500 && error instanceof Error ? error.message : fallback, ...(code && status < 500 ? { code } : {}) },
    status,
  );
};

export const methodNotAllowed = (response: VercelResponse, allowed: string[]) => {
  response.setHeader("Allow", allowed.join(", "));
  return sendJson(response, { error: "Method not allowed" }, 405);
};

/** Strip control characters and collapse whitespace in short user text. */
const isControlChar = (char: string) => {
  const code = char.charCodeAt(0);
  return code <= 0x1f || code === 0x7f;
};
export const cleanText = (value: string) =>
  Array.from(value, (char) => (isControlChar(char) ? " " : char))
    .join("")
    .replace(/\s+/g, " ")
    .trim();

export const CleanString = (min: number, max: number) =>
  z.string().transform(cleanText).pipe(z.string().min(min).max(max));
