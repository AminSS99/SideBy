import { afterEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import * as Sentry from "@sentry/node";
import { buildServerSentryOptions } from "../sentry.js";
import { scrubServerEvent } from "../sentry-scrub.js";

/**
 * M-2: drives the real @sentry/node pipeline (default integrations, so the
 * HTTP server integration attaches request data exactly as on Vercel) with a
 * local http.Server and an in-memory transport. Nothing is sent anywhere.
 *
 * Secret values are joined at runtime so stack-frame source context (which
 * quotes this file) can never contain them verbatim.
 */
const j = (...parts: string[]) => parts.join("");
const SESSION_JWT = j("eyJhbGciOiJSUzI1NiJ9", ".SESSIONPAYLOAD", ".SIG");
const UA = j("Mozilla/5.0 (Private", "UA Device 7)");
const IP_FORWARDED = j("198.51.100.", "23");
const IP_REAL = j("203.0.113.", "77");
const IP_VERCEL = j("192.0.2.", "45");
const IP_CF = j("198.51.100.", "91");
const IP_TRUE = j("203.0.113.", "12");
const GEO_CITY = j("Baku", "PrivateCity");
const GEO_LAT = j("40.40", "9312");
const GEO_POSTAL = j("AZ", "10777");
const QUERY_USER = j("user_", "QueryPII42");
const OUT_QUERY = j("outbound", "QueryPII");
const BEARER = j("sk_live_", "BearerPII");
const BODY_EMAIL = j("pii.person", "@example.com");

const SECRETS = [
  SESSION_JWT, "SESSIONPAYLOAD", UA, IP_FORWARDED, IP_REAL, IP_VERCEL, IP_CF, IP_TRUE,
  GEO_CITY, GEO_LAT, GEO_POSTAL, QUERY_USER, OUT_QUERY, BEARER, BODY_EMAIL,
];

/** Envelope text without stack-frame source context lines. */
function withoutSourceContext(body: string): string {
  return body
    .split("\n")
    .map((line) => {
      try {
        return JSON.stringify(JSON.parse(line), (key, value) =>
          key === "pre_context" || key === "context_line" || key === "post_context" ? undefined : value,
        );
      } catch {
        return line;
      }
    })
    .join("\n");
}

async function probe(options: Record<string, unknown>): Promise<string> {
  const bodies: string[] = [];
  Sentry.init({
    ...options,
    tracesSampleRate: 1,
    transport: (transportOptions) => Sentry.createTransport(transportOptions, async (request) => {
      bodies.push(typeof request.body === "string" ? request.body : new TextDecoder().decode(request.body));
      return { statusCode: 200 };
    }),
  } as Parameters<typeof Sentry.init>[0]);

  const server = http.createServer(async (req, res) => {
    if (req.url?.startsWith("/outbound")) {
      res.end("ok");
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    void body;
    const { port } = server.address() as AddressInfo;
    // An outgoing call inside the request creates a real http breadcrumb.
    await fetch(`http://127.0.0.1:${port}/outbound?uid=${OUT_QUERY}`).then((r) => r.text());
    // Same call the dispatcher makes (api/[...path].ts:97).
    Sentry.captureException(new Error("probe dispatcher failure"));
    res.statusCode = 500;
    res.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  await new Promise<void>((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method: "POST",
        path: `/api/consent?user=${QUERY_USER}&mode=x#frag`,
        headers: {
          "content-type": "application/json",
          cookie: `__session=${SESSION_JWT}; theme=dark`,
          "user-agent": UA,
          authorization: `Bearer ${BEARER}`,
          "x-forwarded-for": IP_FORWARDED,
          "x-real-ip": IP_REAL,
          "x-vercel-forwarded-for": IP_VERCEL,
          "x-vercel-ip-city": GEO_CITY,
          "x-vercel-ip-latitude": GEO_LAT,
          "x-vercel-ip-postal-code": GEO_POSTAL,
          forwarded: `for=${IP_FORWARDED}`,
          "cf-connecting-ip": IP_CF,
          "true-client-ip": IP_TRUE,
        },
      },
      (res) => {
        res.resume();
        res.on("end", resolve);
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify({ email: BODY_EMAIL, analytics: true }));
  });

  await Sentry.flush(3000);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return withoutSourceContext(bodies.join("\n"));
}

describe("server Sentry request privacy (M-2)", () => {
  afterEach(async () => {
    await Sentry.close(200);
  });

  it("control: SDK defaults without dataCollection:false/scrubber leak UA, IP, geo, cookie names and query", async () => {
    const envelope = await probe({ dsn: "https://public@o0.ingest.sentry.io/0" });
    expect(envelope).toContain("probe dispatcher failure");
    expect(envelope).toContain("__session=");
    expect(envelope).toContain(UA);
    expect(envelope).toContain(QUERY_USER);
  });

  it("production options send no cookie, UA, IP, geo, query, body or bearer value", async () => {
    const envelope = await probe(buildServerSentryOptions("https://public@o0.ingest.sentry.io/0"));
    expect(envelope).toContain("probe dispatcher failure"); // the error is still reported
    expect(envelope).toContain("/api/consent"); // with its path
    for (const secret of SECRETS) {
      expect(envelope, `leaked ${secret}`).not.toContain(secret);
    }
    expect(envelope).not.toMatch(/__session|x-vercel-ip|user-agent|"cookies"|query_string/i);
  });

  it("disables PII data collection explicitly via Sentry v11 dataCollection", () => {
    expect(buildServerSentryOptions("https://public@o0.ingest.sentry.io/0").dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    });
  });

  it("drops user IP/geo, query keys and header span attributes in any event", () => {
    const event = scrubServerEvent({
      user: { id: "user_1", ip_address: "{{auto}}", geo: { city: "X" } },
      transaction: "GET /api/x?uid=1",
      breadcrumbs: [{ data: { url: "https://h/x?uid=1", "http.query": "uid=1", from: "/a?b=1" } }],
      spans: [{ description: "GET https://h/y?k=v", data: { "url.full": "https://h/y?k=v", "url.query": "k=v", "http.request.header.x_real_ip": "1.2.3.4", "http.request.header.content_type": "application/json", "user_agent.original": "UA" } }],
      contexts: { trace: { data: { "http.user_agent": "UA", "http.client_ip": "1.2.3.4", "net.peer.ip": "1.2.3.4", "http.target": "/x?uid=1" } } },
    });
    expect(event).toEqual({
      user: { id: "user_1" },
      transaction: "GET /api/x",
      breadcrumbs: [{ data: { url: "https://h/x", from: "/a" } }],
      spans: [{ description: "GET https://h/y", data: { "url.full": "https://h/y", "http.request.header.content_type": "application/json" } }],
      contexts: { trace: { data: { "http.target": "/x" } } },
    });
  });
});
