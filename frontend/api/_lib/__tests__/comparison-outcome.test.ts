import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DbClient } from "../../../src/db/index.js";

const mocks = vi.hoisted(() => ({ createNotification: vi.fn(), push: vi.fn() }));
vi.mock("../notifications.js", () => ({ createNotification: mocks.createNotification }));
vi.mock("../push.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../push.js")>()),
  notifyUserOfComparisonEvent: mocks.push,
}));
vi.mock("../log.js", () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const dbWithLocale = (locale: string) =>
  ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ locale }] }) }) }) }) as unknown as DbClient;

describe("announceComparisonOutcome", () => {
  beforeEach(() => vi.clearAllMocks());

  it("writes an inbox row and pushes in the requester's language", async () => {
    const { announceComparisonOutcome } = await import("../comparison-outcome.js");
    await announceComparisonOutcome({
      db: dbWithLocale("az"), userId: "u1", comparisonId: "c1", query: "Neon vs Turso", outcome: "completed", runStamp: 7,
    });
    expect(mocks.createNotification).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      title: "Araşdırma tamamlandı",
      link: "/app/comparisons/c1",
      dedupeKey: "comparison:c1:completed:7",
    }));
    expect(mocks.push).toHaveBeenCalledWith(expect.objectContaining({
      userId: "u1", payload: expect.objectContaining({ type: "comparison.completed" }),
    }));
  });

  it("still pushes when the inbox is unavailable", async () => {
    mocks.createNotification.mockRejectedValueOnce(new Error("no table"));
    const { announceComparisonOutcome } = await import("../comparison-outcome.js");
    await announceComparisonOutcome({
      db: {} as DbClient, userId: "u1", comparisonId: "c2", query: "a vs b", outcome: "failed", runStamp: 1,
    });
    expect(mocks.push).toHaveBeenCalledWith(expect.objectContaining({
      payload: expect.objectContaining({ type: "comparison.failed", title: "Research needs attention" }),
    }));
  });
});
