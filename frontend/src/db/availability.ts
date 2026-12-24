/**
 * Knows when the database itself refused to answer, as opposed to a query
 * being wrong. Drizzle wraps both in the same "Failed query" error and most
 * routes only pass that message on, so an outage used to look like dozens of
 * unrelated 500s. The driver's own HTTP response is the one place that can
 * tell them apart, so it is noted there, once per request.
 *
 * Server only. Holds no query text, parameters or addresses.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type DatabaseOutage = "quota_exceeded" | "overloaded" | "unreachable";

type RequestScope = { outage: DatabaseOutage | null };

const requestScope = new AsyncLocalStorage<RequestScope>();

/** Run one API request with its own outage note, so requests never mix. */
export const runWithDatabaseScope = <T>(run: () => T): T => requestScope.run({ outage: null }, run);

/** The outage this request ran into, or null. Always null outside a request. */
export const currentDatabaseOutage = (): DatabaseOutage | null => requestScope.getStore()?.outage ?? null;

/** Neon answers 400 for a query it rejects; these statuses mean it never ran one. */
export function classifyDatabaseStatus(status: number): DatabaseOutage | null {
  if (status === 402) return "quota_exceeded";
  if (status === 429) return "overloaded";
  return status >= 500 ? "unreachable" : null;
}

const note = (outage: DatabaseOutage) => {
  const scope = requestScope.getStore();
  if (scope) scope.outage = outage;
};

/** `fetch` for the Neon driver. Passes everything through and only takes notes. */
export async function databaseFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) note("unreachable");
    throw error;
  }
  const outage = classifyDatabaseStatus(response.status);
  if (outage) note(outage);
  return response;
}
