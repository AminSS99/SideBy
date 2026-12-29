import { afterEach, describe, expect, it } from "vitest";
import * as Sentry from "@sentry/node";
import { DrizzleQueryError } from "drizzle-orm";
import { scrubServerSentryEvent, serverBeforeSend } from "../sentry.js";
import { stripQueryParams, toSanitizedDbError } from "../sentry-scrub.js";

describe("scrubServerSentryEvent", () => {
  it("strips Drizzle params tails, bearer tokens, sensitive headers, user PII, and breadcrumb query strings", () => {
    const scrubbed = scrubServerSentryEvent({
      message: 'DB error: select * from users\nparams: ["user_secret@example.com"]',
      exception: {
        values: [
          {
            value:
              'Failed query: insert into users\nparams: ["clerk_123", "secret@example.com"] Bearer sk_live_abc123',
          },
        ],
      },
      user: {
        id: "user_123",
        email: "private@example.com",
        ip_address: "203.0.113.9",
        username: "private_handle",
      },
      request: {
        url: "https://sideby.ai/api/comparisons?token=secret_tok&email=a@b.com#frag",
        query_string: "token=secret_tok",
        cookies: { session: "abc" },
        data: { password: "pw" },
        headers: {
          "x-sideby-api-key": "sb_live_123",
          "x-csrf-token": "csrf_abc",
          authorization: "Bearer secret_jwt",
          cookie: "__session=xyz",
          "x-forwarded-for": "203.0.113.9",
          "content-type": "application/json",
        },
      },
      breadcrumbs: [
        {
          category: "http",
          message: "Failed with Bearer secret_breadcrumb_tok\nparams: [1]",
          data: {
            url: "https://api.example.com/v1/items?apiKey=secret",
            from: "/app/settings?code=123",
            email: "leak@example.com",
            params: ["user_1"],
            status_code: 500,
          },
        },
      ],
      extra: {
        params: ["user_1"],
        token: "top_secret",
        comparisonId: "cmp_123",
      },
    });

    expect(scrubbed.message).toBe("DB error: select * from users");
    expect(scrubbed.exception).toEqual({
      values: [{ value: "Failed query: insert into users" }],
    });
    expect(scrubbed.user).toEqual({ id: "user_123" });
    expect(scrubbed.request).toMatchObject({
      url: "https://sideby.ai/api/comparisons",
      headers: {
        "x-sideby-api-key": "[REDACTED]",
        "x-csrf-token": "[REDACTED]",
        authorization: "[REDACTED]",
        cookie: "[REDACTED]",
        "x-forwarded-for": "[REDACTED]",
        "content-type": "application/json",
      },
    });
    expect((scrubbed.request as Record<string, unknown>).cookies).toBeUndefined();
    expect((scrubbed.request as Record<string, unknown>).query_string).toBeUndefined();
    expect((scrubbed.request as Record<string, unknown>).data).toBeUndefined();
    expect(scrubbed.breadcrumbs).toEqual([
      {
        category: "http",
        message: "Failed with Bearer [REDACTED]",
        data: {
          url: "https://api.example.com/v1/items",
          from: "/app/settings",
          status_code: 500,
        },
      },
    ]);
    expect(scrubbed.extra).toEqual({ comparisonId: "cmp_123" });
  });
});

/**
 * M-1: drives the real @sentry/node pipeline (ExtraErrorData + LinkedErrors,
 * console-style breadcrumbs) into a fake transport and inspects the envelope
 * that would leave the function. Any route that captures a raw Drizzle error
 * must not leak bound params.
 */
const USER_ID = "user_2pIIcLeRkId";
const IP = "198.51.100.23";
const UA = "Mozilla/5.0 (PII-Agent; Private Device 7)";

async function captureEnvelope(beforeSend: (event: Sentry.ErrorEvent) => Sentry.ErrorEvent | null): Promise<string> {
  const bodies: string[] = [];
  Sentry.init({
    dsn: "https://public@o0.ingest.sentry.io/0",
    defaultIntegrations: false,
    integrations: [Sentry.extraErrorDataIntegration({ depth: 5 }), Sentry.linkedErrorsIntegration()],
    beforeSend,
    transport: (options) => Sentry.createTransport(options, async (request) => {
      bodies.push(typeof request.body === "string" ? request.body : new TextDecoder().decode(request.body));
      return { statusCode: 200 };
    }),
  });
  const message = `Failed query: insert into "consent_records" values ($1, $2, $3)\nparams: ${USER_ID},${IP},${UA}`;
  Sentry.addBreadcrumb({ category: "console", level: "error", message: `Suppressed internal error detail from API response ${message}`, data: { arguments: [message] } });
  Sentry.setExtra("lastQuery", { sql: "insert …", params: [USER_ID, IP, UA] });
  Sentry.captureException(
    new DrizzleQueryError('insert into "consent_records" values ($1, $2, $3)', [USER_ID, IP, UA], Object.assign(new Error("db down"), { code: "08006" })),
  );
  await Sentry.flush(2000);
  return bodies.join("\n");
}

describe("server Sentry scrubbing (M-1)", () => {
  afterEach(async () => {
    await Sentry.close(100);
  });

  it("control: a header-only beforeSend leaks the Drizzle params", async () => {
    const envelope = await captureEnvelope((event) => event);
    expect(envelope).toContain(IP);
    expect(envelope).toContain(USER_ID);
  });

  it("strips params from exception values, breadcrumbs, extra and contexts", async () => {
    const envelope = await captureEnvelope((event) => serverBeforeSend(event));
    expect(envelope).toContain("Failed query: insert into"); // the event itself is still reported
    for (const secret of [USER_ID, IP, UA]) {
      expect(envelope).not.toContain(secret);
    }
  });

  it("strips only the params tail of a message", () => {
    expect(stripQueryParams('Failed query: select 1\nparams: a,b')).toBe("Failed query: select 1");
    expect(stripQueryParams("plain message")).toBe("plain message");
    expect(stripQueryParams('violates "fk_users" Key (id)=(user_1) is not present')).toBe('violates "fk_users" Key (id)=([redacted]) is not present');
    expect(stripQueryParams("Authorization failed for Bearer sk_live_x1")).toBe("Authorization failed for Bearer [redacted]");
  });

  it("keeps only label, SQLSTATE and constraint in a sanitized DB error", () => {
    const raw = new DrizzleQueryError("insert …", [USER_ID, IP], Object.assign(new Error(`Key (id)=(${USER_ID})`), { code: "23503", constraint: "fk_users" }));
    const { error, tags } = toSanitizedDbError("consent_db_error", raw);
    expect(error.message).toBe("consent_db_error");
    expect(error.cause).toBeUndefined();
    expect(tags).toEqual({ pg_code: "23503", pg_constraint: "fk_users", error_type: "DrizzleQueryError" });
  });

  it("still redacts a valid Key (col)=(val) after an unterminated or overlong Key ( prefix", () => {
    const overlong = `Key (${"a".repeat(195)} Key (email)=(secret@example.com)`;
    expect(stripQueryParams(overlong)).toBe(
      `Key (${"a".repeat(195)} Key (email)=([redacted])`,
    );
    const shortNested = "Key (foo Key (email)=(secret@example.com)";
    expect(stripQueryParams(shortNested)).toBe(
      "Key (foo Key (email)=([redacted])",
    );
  });
});
