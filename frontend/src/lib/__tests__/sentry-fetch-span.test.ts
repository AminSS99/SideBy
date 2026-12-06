// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import * as Sentry from "@sentry/react";
import { scrubClientBreadcrumb, scrubClientEvent } from "../sentry";

const QUERY = ["private", "SearchText42"].join("");
const USER = ["user_", "TraceProbe"].join("");
const WORKSPACE = ["workspace_", "TraceProbe"].join("");
const FRAGMENT = ["fragment", "TraceProbe"].join("");

async function probe(scrub: boolean) {
  const bodies: string[] = [];
  const rawSpans: Array<{ op?: string; data?: Record<string, unknown> }> = [];
  const received: string[] = [];
  const server = http.createServer((req, res) => {
    received.push(req.url ?? "");
    res.end("ok");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    Sentry.init({
      dsn: "https://public@o0.ingest.sentry.io/0",
      sendDefaultPii: false,
      integrations: [Sentry.browserTracingIntegration({ instrumentPageLoad: false, instrumentNavigation: false })],
      tracesSampleRate: 1,
      beforeSendTransaction: (event) => {
        // Snapshot before our hook, proving spans came from SDK fetch instrumentation.
        rawSpans.push(...JSON.parse(JSON.stringify(event.spans ?? [])));
        return scrub ? scrubClientEvent(event) : event;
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
    await Sentry.flush(2000);
    return { body: bodies.join("\n"), rawSpans, received };
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

describe("real browser SDK fetch-span privacy (M-3)", () => {
  afterEach(async () => { await Sentry.close(100); });

  it("control: real browser tracing records query and fragment values before scrubbing", async () => {
    const { body, rawSpans, received } = await probe(false);
    expect(received).toHaveLength(1);
    expect(received[0]).toContain(QUERY);
    expect(rawSpans.some((span) => span.op === "http.client" && String(span.data?.["http.query"] ?? "").includes(QUERY))).toBe(true);
    for (const secret of [QUERY, USER, WORKSPACE, FRAGMENT]) expect(body).toContain(secret);
  });

  it("scrubs the real fetch span before it reaches the in-memory transport", async () => {
    const { body, rawSpans, received } = await probe(true);
    expect(received).toHaveLength(1);
    expect(rawSpans.some((span) => span.op === "http.client" && String(span.data?.["http.query"] ?? "").includes(QUERY))).toBe(true);
    expect(body).toContain('"type":"transaction"');
    expect(body).toContain("/api/search");
    expect(body).toContain('"http.response.status_code":200');
    for (const secret of [QUERY, USER, WORKSPACE, FRAGMENT]) expect(body, `leaked ${secret}`).not.toContain(secret);
    expect(body).not.toMatch(/"http.query"|"http.fragment"|"url.query"/);
  });
});
