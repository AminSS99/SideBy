import { describe, expect, it } from "vitest";
import type * as Sentry from "@sentry/react";
import { scrubClientSentryEvent } from "../sentry";

describe("scrubClientSentryEvent", () => {
  it("drops localhost events completely", () => {
    const result = scrubClientSentryEvent({
      request: { url: "http://localhost:4173/app" },
    } as Sentry.Event);
    expect(result).toBeNull();
  });

  it("scrubs request URLs, breadcrumb URLs, user PII, and sensitive extra keys in production events", () => {
    const result = scrubClientSentryEvent({
      request: {
        url: "https://sideby.ai/auth/callback?code=oauth123&ticket=t1&view=summary",
        headers: {
          "x-sideby-api-key": "sb_secret",
          accept: "application/json",
        },
      },
      user: {
        id: "user_1",
        email: "person@example.com",
        ip_address: "198.51.100.1",
        username: "person",
      },
      breadcrumbs: [
        {
          category: "navigation",
          data: {
            from: "/app/comparisons?token=abc&tab=summary",
            to: "/compare/react-vs-vue?email=person@example.com&ref=share",
          },
        },
      ],
      extra: {
        token: "secret_tok",
        email: "person@example.com",
        route: "/app/comparisons",
      },
    } as unknown as Sentry.Event);

    expect(result).not.toBeNull();
    expect(result?.request?.url).toBe(
      "https://sideby.ai/auth/callback?code=%5BREDACTED%5D&ticket=%5BREDACTED%5D&view=summary",
    );
    expect(result?.request?.headers).toEqual({
      "x-sideby-api-key": "[REDACTED]",
      accept: "application/json",
    });
    expect(result?.user).toEqual({ id: "user_1" });
    expect(result?.breadcrumbs?.[0]?.data).toEqual({
      from: "/app/comparisons?token=%5BREDACTED%5D&tab=summary",
      to: "/compare/react-vs-vue?email=%5BREDACTED%5D&ref=share",
    });
    expect(result?.extra).toEqual({ route: "/app/comparisons" });
  });
});
