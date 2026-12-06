import { describe, expect, it } from "vitest";
import { scrubServerSentryEvent } from "../sentry.js";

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
