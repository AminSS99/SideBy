import { describe, expect, it, vi } from "vitest";
import { resolveEntityImages } from "../index.js";
import { candidate } from "./helpers.js";

const { chat } = vi.hoisted(() => ({ chat: vi.fn(async () => { throw new Error("unavailable"); }) }));
vi.mock("../../llm.js", () => ({ llmChat: chat }));

describe("actual image model attempts", () => {
  it("makes at most one pinned attempt per entity and disables implicit model fallback", async () => {
    await resolveEntityImages({ entities: [{ name: "iPhone 16" }] }, {
      env: (key) => key.endsWith("_API_KEY") ? "test-only" : undefined,
      cacheGet: async () => null,
      cacheSet: async () => undefined,
      budget: async () => ({ allowed: true }),
      providers: [{ name: "Mock", kind: "open", isConfigured: () => true, search: async () => [candidate()] }],
    });
    expect(chat).toHaveBeenCalledTimes(1);
    for (const call of chat.mock.calls as unknown[][]) {
      expect(call[1]).toMatchObject({ modelId: "deepseek:deepseek-flash", allowFallback: false, signal: expect.any(AbortSignal) });
    }
  });
});
