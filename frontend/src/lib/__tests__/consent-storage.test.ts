// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { saveConsent } from "../consent";
afterEach(() => vi.restoreAllMocks());

it("honors a consent decision in memory when browser storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Storage blocked", "SecurityError"); });
  expect(saveConsent("rejected", "settings")).toMatchObject({ analytics: "rejected", source: "settings" });
});
