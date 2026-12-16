import { beforeEach, describe, expect, it, vi } from "vitest";
import { comparisonCache, userComparisonCacheKey } from "../cache-layer.js";

describe("Workspace & project hot-cache isolation (G1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("isolates hot-cache keys across workspaces and projects for the same user", () => {
    const slug = `workspace-iso-${Date.now()}`;
    const wsAResult = { slug, query: "Notion vs Linear for secret Project Alpha" };
    const wsBResult = { slug, query: "Notion vs Linear for public Team Beta" };

    const keyA = userComparisonCacheKey("user_1", slug, "ws_a", "proj_1");
    const keyB = userComparisonCacheKey("user_1", slug, "ws_b", "proj_1");
    const keyAProj2 = userComparisonCacheKey("user_1", slug, "ws_a", "proj_2");

    comparisonCache.set(keyA, wsAResult, 60_000);

    expect(comparisonCache.get(keyA)).toEqual(wsAResult);
    expect(comparisonCache.get(keyB)).toBeNull();
    expect(comparisonCache.get(keyAProj2)).toBeNull();

    comparisonCache.set(keyB, wsBResult, 60_000);
    expect(comparisonCache.get(keyA)).toEqual(wsAResult);
    expect(comparisonCache.get(keyB)).toEqual(wsBResult);
  });

  it("keeps 2-argument userComparisonCacheKey backwards compatible when scope is absent", () => {
    expect(userComparisonCacheKey("user_1", "react-vs-vue")).toBe("user:user_1:react-vs-vue");
    expect(userComparisonCacheKey("user_1", "react-vs-vue", "ws_1")).toBe(
      "user:user_1:ws:ws_1:proj:none:react-vs-vue",
    );
  });
});
