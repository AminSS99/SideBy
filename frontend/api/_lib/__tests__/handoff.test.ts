import { beforeEach, describe, expect, it, vi } from "vitest";

const kvStore = vi.hoisted(() => new Map<string, unknown>());

vi.mock("../redis.js", () => ({
  redisGet: vi.fn(async (key: string) => kvStore.get(key) ?? null),
  redisSet: vi.fn(async (key: string, value: unknown) => {
    kvStore.set(key, value);
  }),
}));

import {
  claimHandoffTicket,
  createHandoffTicket,
  getHandoffTicket,
  signHandoffToken,
  verifyHandoffToken,
} from "../handoff-token.js";

describe("Desktop <-> iPhone handoff protocol", () => {
  beforeEach(() => {
    kvStore.clear();
  });

  it("signs and verifies HMAC handoff tokens and rejects tampered tokens", () => {
    const token = signHandoffToken("11111111-1111-4111-8111-111111111111", "secret-123");
    expect(verifyHandoffToken(token, "secret-123")).toEqual({
      ticketId: "11111111-1111-4111-8111-111111111111",
    });

    const tampered = `${token.slice(0, -1)}Z`;
    expect(verifyHandoffToken(tampered, "secret-123")).toBeNull();
    expect(verifyHandoffToken("not-even-close", "secret-123")).toBeNull();
  });

  it("creates, polls, and claims a handoff ticket with weights preserved", async () => {
    const now = new Date("2026-12-16T08:00:00.000Z");
    const created = await createHandoffTicket(
      "user_alice",
      {
        target: "comparison",
        comparisonId: "22222222-2222-4222-8222-222222222222",
        weights: { Performance: 5, Pricing: 3 },
        workspaceId: "33333333-3333-4333-8333-333333333333",
        sourceDevice: "web",
      },
      now,
    );

    expect(created.webUrl).toContain("/handoff/");
    expect(created.nativeUrl).toContain("sideby://handoff/");

    const pending = await getHandoffTicket(
      created.ticket.id,
      "user_alice",
      new Date("2026-12-16T08:00:30.000Z"),
    );
    expect(pending?.status).toBe("pending");

    const claimed = await claimHandoffTicket({
      token: created.token,
      userId: "user_alice",
      deviceName: "Amin's iPhone",
      platform: "ios",
      now: new Date("2026-12-16T08:01:00.000Z"),
    });

    expect(claimed.comparisonId).toBe("22222222-2222-4222-8222-222222222222");
    expect(claimed.weights).toEqual({ Performance: 5, Pricing: 3 });
    expect(claimed.claimedDevice).toBe("Amin's iPhone");

    const after = await getHandoffTicket(
      created.ticket.id,
      "user_alice",
      new Date("2026-12-16T08:01:30.000Z"),
    );
    expect(after?.status).toBe("claimed");
  });

  it("blocks another user from polling or claiming a ticket", async () => {
    const created = await createHandoffTicket("user_alice", {
      target: "library",
      sourceDevice: "web",
    });

    await expect(getHandoffTicket(created.ticket.id, "user_mallory")).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(
      claimHandoffTicket({ token: created.token, userId: "user_mallory", platform: "ios" }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects expired tickets cleanly", async () => {
    const created = await createHandoffTicket(
      "user_alice",
      { target: "library", sourceDevice: "web" },
      new Date("2026-12-16T08:00:00.000Z"),
    );

    expect(
      await getHandoffTicket(created.ticket.id, "user_alice", new Date("2026-12-16T08:20:00.000Z")),
    ).toBeNull();

    await expect(
      claimHandoffTicket({
        token: created.token,
        userId: "user_alice",
        now: new Date("2026-12-16T08:20:00.000Z"),
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
