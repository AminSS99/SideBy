// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import * as Sentry from "@sentry/react";
import { scrubClientBreadcrumb, scrubClientStreamedSpan } from "../sentry";

const QUERY = ["private", "SearchText42"].join("");
const USER = ["user_", "TraceProbe"].join("");
const WORKSPACE = ["workspace_", "TraceProbe"].join("");
const FRAGMENT = ["fragment", "TraceProbe"].join("");

async function probe(scrub: boolean) {
  const bodies: string[] = [];
  const rawSpans: Array<{ name?: string; attributes?: Record<string, unknown>; op?: string; data?: Record<string, unknown> }> = [];
  const received: string[] = [];
  const server = http.createServer((req, res) => {
    received.push(req.url ?? "");
    res.end("ok");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  // Node's undici fetch.toString() returns JS source instead of "[native code]",
  // so Sentry v11's supportsNativeFetch() skips wrapping it unless shimmed to match browsers.
  const originalToStringDescriptor = Object.getOwnPropertyDescriptor(globalThis.fetch, "toString");
  Object.defineProperty(globalThis.fetch, "toString", {
    value: () => "function fetch() { [native code] }",
    configurable: true,
  });
  try {
    Sentry.init({
      dsn: "https://public@o0.ingest.sentry.io/0",
      integrations: [Sentry.browserTracingIntegration({ instrumentPageLoad: false, instrumentNavigation: false })],
      tracesSampleRate: 1,
      beforeSendSpan: (span) => {
        // Snapshot before our hook, proving spans came from SDK fetch instrumentation.
        rawSpans.push(JSON.parse(JSON.stringify(span)));
        return scrub ? scrubClientStreamedSpan(span) : span;
      },
      beforeBreadcrumb: (crumb) => scrub ? scrubClientBreadcrumb(crumb) : crumb,
      transport: (options) => Sentry.createTransport(options, async (request) => {
        bodies.push(typeof request.body === "string" ? request.body : new TextDecoder().decode(request.body));
        return { statusCode: 200 };
      }),
    });
    await Sentry.startSpan({ name: "client fetch privacy probe", op: "ui.action", forceTransaction: true }, async () => {
      const response = await fetch(`http://127.0.0.1:${port}/api/search?q=${QUERY}&user=${USER}&workspaceId=${WORKSPACE}#${FRAGMENT}`);
      expect(await response.text()).toBe("ok");
    });
    // Wait past @sentry/browser's 300ms HTTP_TIMING_WAIT_MS fallback when jsdom has no ResourceTiming.
    await new Promise((resolve) => setTimeout(resolve, 350));
    await Sentry.flush(2000);
    return { body: bodies.join("\n"), rawSpans, received };
  } finally {
    if (originalToStringDescriptor) {
      Object.defineProperty(globalThis.fetch, "toString", originalToStringDescriptor);
    } else {
      delete (globalThis.fetch as { toString?: unknown }).toString;
    }
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

const hasRawFetchQuery = (
  spans: Array<{ name?: string; attributes?: Record<string, unknown>; op?: string; data?: Record<string, unknown> }>,
) =>
  spans.some((span) => {
    const op = span.op ?? span.attributes?.["sentry.op"];
    const urlFull = String(span.attributes?.["url.full"] ?? span.data?.["http.query"] ?? "");
    const urlQuery = String(span.attributes?.["url.query"] ?? span.data?.["http.query"] ?? "");
    return op === "http.client" && (urlFull.includes(QUERY) || urlQuery.includes(QUERY));
  });

describe("real browser SDK fetch-span privacy (M-3)", () => {
  afterEach(async () => { await Sentry.close(100); });

  it("control: real browser tracing records query and fragment values before scrubbing", async () => {
    const { body, rawSpans, received } = await probe(false);
    expect(received).toHaveLength(1);
    expect(received[0]).toContain(QUERY);
    expect(hasRawFetchQuery(rawSpans)).toBe(true);
    for (const secret of [QUERY, USER, WORKSPACE, FRAGMENT]) expect(body).toContain(secret);
  });

  it("scrubs the real fetch span before it reaches the in-memory transport", async () => {
    const { body, rawSpans, received } = await probe(true);
    expect(received).toHaveLength(1);
    expect(hasRawFetchQuery(rawSpans)).toBe(true);
    expect(body).toContain('"type":"span"');
    expect(body).toContain("/api/search");
    expect(body).toContain('"http.response.status_code":{"value":200');
    for (const secret of [QUERY, USER, WORKSPACE, FRAGMENT]) expect(body, `leaked ${secret}`).not.toContain(secret);
    expect(body).not.toMatch(/"http.query"|"http.fragment"|"url.query"|"url.fragment"/);
  });
});
