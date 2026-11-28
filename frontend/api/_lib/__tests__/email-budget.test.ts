import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const counters = new Map<string, number>();
vi.mock("../redis.js", () => ({
  redisIncrement: vi.fn(async (key: string, amount = 1) => {
    const next = (counters.get(key) ?? 0) + amount;
    counters.set(key, next);
    return next;
  }),
}));
vi.mock("../log.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { sendEmail } from "../email.js";

describe("email spend guards", () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "e" }), { status: 200 }));

  beforeEach(() => {
    counters.clear();
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("RESEND_API_KEY", "re_test");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("stops sending to one user after the per-user daily cap", async () => {
    vi.stubEnv("EMAIL_PER_USER_DAILY_CAP", "2");
    for (let i = 0; i < 4; i += 1) {
      await sendEmail({ to: "a@example.com", subject: "s", html: "h", budgetUserKey: "user_a" });
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops all sends after the global daily cap, including billing alerts", async () => {
    vi.stubEnv("EMAIL_DAILY_CAP", "3");
    for (let i = 0; i < 5; i += 1) {
      await sendEmail({ to: `u${i}@example.com`, subject: "s", html: "h" });
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
