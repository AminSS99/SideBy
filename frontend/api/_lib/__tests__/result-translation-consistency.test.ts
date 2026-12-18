import { describe, expect, it, vi } from "vitest";

const { generateObject } = vi.hoisted(() => ({ generateObject: vi.fn() }));
vi.mock("../providers/index.js", () => ({ getPrimaryProvider: () => ({ generateObject }) }));

import { translateStrings } from "../result-translation.js";

describe("translation consistency", () => {
  it("translates a repeated string once and reuses the wording", async () => {
    let call = 0;
    // A model that never words the same thing the same way twice.
    generateObject.mockImplementation(async (messages: Array<{ content: string }>) => ({
      data: { translations: (JSON.parse(messages[1].content) as string[]).map((text) => `${text}#${++call}`) },
    }));
    const out = await translateStrings(["Pricing", "Speed", "Pricing"], "az");
    expect(out[0]).toBe(out[2]);
    expect(out[1]).not.toBe(out[0]);
    expect(JSON.parse(generateObject.mock.calls[0][0][1].content)).toEqual(["Pricing", "Speed"]);
  });
});
