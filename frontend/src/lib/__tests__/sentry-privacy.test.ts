// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/react";
import { scrubClientBreadcrumb, scrubClientEvent } from "../sentry";

/**
 * M-2 (client): drives the real @sentry/react pipeline (browser default
 * integrations: HttpContext, Breadcrumbs, LinkedErrors) into an in-memory
 * transport. No cookie, query string, fragment or user IP may leave.
 */
// Pass through to the real SDK; only init is interceptable so the production
// configuration test can inject an in-memory transport without hosted traffic.
vi.mock("@sentry/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sentry/react")>();
  return { ...actual, init: vi.fn(actual.init) };
});

const j = (...parts: string[]) => parts.join("");
const QUERY_EMAIL = j("client.pii", "@example.com");
const QUERY_TOKEN = j("tok_", "ClientPII77");
const FRAGMENT = j("frag", "PII");
const NAV_QUERY = j("nav", "QueryPII");
const SESSION = j("eyJclient", "SESSIONJWT");

async function captureEnvelope(): Promise<string> {
  const bodies: string[] = [];
  document.cookie = `__session=${SESSION}`;
  window.history.pushState({}, "", `/app/comparisons?email=${QUERY_EMAIL}&token=${QUERY_TOKEN}#${FRAGMENT}`);
  Sentry.init({
    dsn: "https://public@o0.ingest.sentry.io/0",
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    beforeSend: (event) => scrubClientEvent(event),
    beforeBreadcrumb: (breadcrumb) => scrubClientBreadcrumb(breadcrumb),
    transport: (options) => Sentry.createTransport(options, async (request) => {
      bodies.push(typeof request.body === "string" ? request.body : new TextDecoder().decode(request.body));
      return { statusCode: 200 };
    }),
  });
  Sentry.addBreadcrumb({ category: "navigation", data: { from: `/app?q=${NAV_QUERY}`, to: `/app/uploads?x=${NAV_QUERY}` } });
  Sentry.addBreadcrumb({ category: "fetch", data: { url: `/api/chat?user=${NAV_QUERY}`, "http.query": `user=${NAV_QUERY}` } });
  Sentry.setUser({ ip_address: "198.51.100.88" });
  Sentry.captureException(new Error("client probe failure"));
  await Sentry.flush(2000);
  return bodies.join("\n");
}

describe("client Sentry privacy (M-2)", () => {
  afterEach(async () => {
    await Sentry.close(100);
    document.cookie = "__session=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("sends the error and path, but no cookie, query, fragment or user IP", async () => {
    const envelope = await captureEnvelope();
    expect(envelope).toContain("client probe failure");
    expect(envelope).toContain("/app/comparisons");
    for (const secret of [QUERY_EMAIL, QUERY_TOKEN, FRAGMENT, NAV_QUERY, SESSION, "198.51.100.88"]) {
      expect(envelope, `leaked ${secret}`).not.toContain(secret);
    }
  });

  it("strips the query from request url and referer and drops cookies/bodies", () => {
    const event = scrubClientEvent({
      request: {
        url: "https://sideby.app/app?email=a@b.c",
        query_string: "email=a@b.c",
        cookies: { __session: "x" },
        data: { email: "a@b.c" },
        headers: { Referer: "https://sideby.app/x?y=1", Cookie: "__session=x", "User-Agent": "UA" },
      },
      user: { id: "u", ip_address: "{{auto}}" },
      transaction: "/app?email=a@b.c",
    });
    expect(event).toEqual({
      request: { url: "https://sideby.app/app", headers: { Referer: "https://sideby.app/x", "User-Agent": "UA" } },
      user: { id: "u" },
      transaction: "/app",
    });
  });
});


describe("client tracing privacy (M-3)", () => {
  it("scrubs span URLs, descriptions and root trace data while preserving useful attributes", () => {
    const data = () => ({
      url: "/api/search?q=private#fragment",
      "http.url": "https://sideby.ink/api/search?user=private#fragment",
      "url.full": "https://sideby.ink/api/team?workspaceId=private#fragment",
      "http.query": "q=private", "http.fragment": "fragment", "url.query": "user=private",
      "http.method": "GET", "http.response.status_code": 200,
    });
    const event = scrubClientEvent({
      spans: [{ description: "GET /api/search?q=private#fragment", data: data() }, { op: "render" }],
      contexts: { trace: { data: data() }, browser: { name: "Safari" } },
    });
    const expected = {
      url: "/api/search", "http.url": "https://sideby.ink/api/search",
      "url.full": "https://sideby.ink/api/team", "http.method": "GET", "http.response.status_code": 200,
    };
    expect(event.spans).toEqual([{ description: "GET /api/search", data: expected }, { op: "render" }]);
    expect(event.contexts.trace.data).toEqual(expected);
    expect(event.contexts.browser).toEqual({ name: "Safari" });
  });

  it("strips the query and fragment from LCP resource URLs (I-2)", () => {
    const lcp = () => ({
      "lcp.url": "https://sideby.ink/img/avatar.png?token=private#fragment",
      "browser.web_vital.lcp.url": "https://sideby.ink/img/avatar.png?token=private#fragment",
      "lcp.element": "img.avatar",
    });
    const event = scrubClientEvent({
      spans: [{ description: "pageload", data: lcp() }],
      contexts: { trace: { data: lcp() } },
    });
    const expected = {
      "lcp.url": "https://sideby.ink/img/avatar.png",
      "browser.web_vital.lcp.url": "https://sideby.ink/img/avatar.png",
      "lcp.element": "img.avatar",
    };
    expect(event.spans[0].data).toEqual(expected);
    expect(event.contexts.trace.data).toEqual(expected);
  });

  it("production initialization has no Replay integration or recording", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "https://public@o0.ingest.sentry.io/0");
    vi.stubEnv("VITE_SENTRY_ENABLE_IN_DEVELOPMENT", "true");
    vi.resetModules();
    const { initSentry, Sentry: sdk } = await import("../sentry");
    const realInit = (await vi.importActual<typeof import("@sentry/react")>("@sentry/react")).init;
    const initSpy = vi.mocked(sdk.init).mockImplementation((options) => realInit({
      ...options,
      transport: (transportOptions) => sdk.createTransport(transportOptions, async () => ({ statusCode: 200 })),
    }));
    try {
      initSentry();
      const client = sdk.getClient();
      expect(client).toBeDefined();
      const options = client?.getOptions() as Parameters<typeof sdk.init>[0];
      expect(options?.dataCollection).toEqual({
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      });
      expect(options?.replaysSessionSampleRate).toBe(0);
      expect(options?.replaysOnErrorSampleRate).toBe(0);
      expect(client?.getIntegrationByName("Replay")).toBeUndefined();
      expect(sdk.getReplay()).toBeUndefined();
    } finally {
      await sdk.close(100);
      initSpy.mockImplementation(realInit);
      vi.unstubAllEnvs();
    }
  });
});
