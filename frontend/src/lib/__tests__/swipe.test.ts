// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ownsHorizontalGesture, swipeStep } from "../swipe";

describe("tab swiping", () => {
  it("needs a clear sideways movement", () => {
    expect(swipeStep(-120, 10)).toBe(1);
    expect(swipeStep(120, -10)).toBe(-1);
    expect(swipeStep(-40, 0)).toBe(0);
    // A diagonal drag is a scroll, not a tab change.
    expect(swipeStep(-100, 80)).toBe(0);
  });

  it("leaves sliders, fields and sideways scrollers alone", () => {
    const root = document.createElement("div");
    root.innerHTML = `<p id="text">x</p><input id="range" type="range"><div id="table" style="overflow-x:auto"><span id="cell">y</span></div>`;
    document.body.append(root);
    const table = root.querySelector("#table")!;
    Object.defineProperty(table, "scrollWidth", { value: 600 });
    Object.defineProperty(table, "clientWidth", { value: 300 });

    expect(ownsHorizontalGesture(root.querySelector("#text"), root)).toBe(false);
    expect(ownsHorizontalGesture(root.querySelector("#range"), root)).toBe(true);
    expect(ownsHorizontalGesture(root.querySelector("#cell"), root)).toBe(true);
    root.remove();
  });
});
