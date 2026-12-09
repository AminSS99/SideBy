import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const counters = new Map<string, number>();
let counterStoreDown = false;
vi.mock("../redis.js", () => ({
  redisIncrement: vi.fn(async (key: string, amount = 1) => {
    if (counterStoreDown) throw Object.assign(new Error("Redis is unavailable."), { statusCode: 503 });
    const next = (counters.get(key) ?? 0) + amount;
    counters.set(key, next);
    return next;
  }),
}));
vi.mock("../log.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { redisIncrement } from "../redis.js";
import { isAlwaysSendEmail, sendBillingAlert, sendEmail } from "../email.js";

describe("email spend guards", () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "e" }), { status: 200 }));

  beforeEach(() => {
    counters.clear();
    counterStoreDown = false;
    fetchMock.mockClear();
    vi.mocked(redisIncrement).mockClear();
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

  it("stops untagged and notification sends after the global daily cap", async () => {
    vi.stubEnv("EMAIL_DAILY_CAP", "3");
    for (let i = 0; i < 5; i += 1) {
      await sendEmail({ to: `u${i}@example.com`, subject: "s", html: "h", category: i % 2 ? "notification" : undefined });
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps notifications fail-closed when the counter store is unavailable", async () => {
    counterStoreDown = true;
    const result = await sendEmail({ to: "a@example.com", subject: "s", html: "h", category: "notification", budgetUserKey: "user_a" });
    expect(result).toEqual({ skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("always sends billing emails after the global cap is spent", async () => {
    vi.stubEnv("EMAIL_DAILY_CAP", "1");
    await sendEmail({ to: "n@example.com", subject: "s", html: "h" });
    await sendEmail({ to: "n2@example.com", subject: "s", html: "h" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await sendEmail({ to: "b@example.com", subject: "billing", html: "h", category: "billing" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("always sends billing emails when the counter store is down, without touching it", async () => {
    counterStoreDown = true;
    await sendEmail({ to: "b@example.com", subject: "billing", html: "h", category: "billing" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(redisIncrement).not.toHaveBeenCalled();
  });

  it("L-2: a user over their own cap does not use up the global budget", async () => {
    vi.stubEnv("EMAIL_PER_USER_DAILY_CAP", "1");
    vi.stubEnv("EMAIL_DAILY_CAP", "3");
    for (let i = 0; i < 10; i += 1) {
      await sendEmail({ to: "busy@example.com", subject: "s", html: "h", budgetUserKey: "user_busy" });
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const day = new Date().toISOString().slice(0, 10);
    expect(counters.get(`email:global:${day}`)).toBe(1);

    await sendEmail({ to: "a@example.com", subject: "s", html: "h", budgetUserKey: "user_a" });
    await sendEmail({ to: "b@example.com", subject: "s", html: "h", budgetUserKey: "user_b" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("sends the Dodo past-due billing alert even with Redis down", async () => {
    counterStoreDown = true;
    await sendBillingAlert({ email: "owner@example.com", subject: "SideBy billing needs attention", message: "Past due." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("classes only billing as always-send (no unbudgeted security category, L-1)", () => {
    expect(isAlwaysSendEmail("billing")).toBe(true);
    // @ts-expect-error "security" was removed from EmailCategory until it has a per-recipient cap.
    expect(isAlwaysSendEmail("security")).toBe(false);
    expect(isAlwaysSendEmail("notification")).toBe(false);
    expect(isAlwaysSendEmail(undefined)).toBe(false);
  });
});
