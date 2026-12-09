// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { installDomMutationGuard } from "../dom-mutation-guard";

/**
 * SIDEBY-E: a translator/extension moved a React-owned text node into its own
 * wrapper, then React's removeChild threw NotFoundError and the app crashed
 * into the global error screen.
 */
describe("DOM mutation guard", () => {
  beforeAll(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    installDomMutationGuard();
  });

  it("skips removeChild for a node a translator moved, instead of throwing", () => {
    const parent = document.createElement("div");
    const text = document.createTextNode("Compare");
    parent.appendChild(text);
    // Translator-style edit: wrap the text node in a <font> element.
    const font = document.createElement("font");
    parent.replaceChild(font, text);
    font.appendChild(text);

    expect(() => parent.removeChild(text)).not.toThrow();
    expect(font.contains(text)).toBe(true);
  });

  it("skips insertBefore with a moved reference node", () => {
    const parent = document.createElement("div");
    const ref = document.createElement("span");
    parent.appendChild(ref);
    document.createElement("section").appendChild(ref);

    const fresh = document.createElement("b");
    expect(() => parent.insertBefore(fresh, ref)).not.toThrow();
  });

  it("leaves normal DOM operations unchanged", () => {
    const parent = document.createElement("ul");
    const a = document.createElement("li");
    const b = document.createElement("li");
    parent.appendChild(b);
    parent.insertBefore(a, b);
    expect(Array.from(parent.children)).toEqual([a, b]);
    parent.removeChild(a);
    expect(Array.from(parent.children)).toEqual([b]);
    parent.insertBefore(a, null);
    expect(Array.from(parent.children)).toEqual([b, a]);
  });
});
