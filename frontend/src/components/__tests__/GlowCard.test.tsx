// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GlowCard } from "../GlowCard";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("coalesces pointer bursts into one layout read and uses the latest position", () => {
  let frame: FrameRequestCallback | undefined;
  const schedule = vi.fn((callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal("requestAnimationFrame", schedule);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const { container } = render(<GlowCard>Content</GlowCard>);
  const card = container.firstElementChild as HTMLDivElement;
  const measure = vi.spyOn(card, "getBoundingClientRect").mockReturnValue({ left: 10, top: 20 } as DOMRect);
  fireEvent.mouseMove(card, { clientX: 20, clientY: 30 });
  fireEvent.mouseMove(card, { clientX: 70, clientY: 90 });
  expect(schedule).toHaveBeenCalledTimes(1);
  expect(measure).not.toHaveBeenCalled();
  frame!(0);
  expect(measure).toHaveBeenCalledTimes(1);
  expect(card.style.getPropertyValue("--mouse-x")).toBe("60px");
  expect(card.style.getPropertyValue("--mouse-y")).toBe("70px");
});

it("cancels pending animation work when the card unmounts", () => {
  vi.stubGlobal("requestAnimationFrame", vi.fn(() => 42));
  const cancel = vi.fn();
  vi.stubGlobal("cancelAnimationFrame", cancel);
  const { container, unmount } = render(<GlowCard>Content</GlowCard>);
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 20, clientY: 30 });
  unmount();
  expect(cancel).toHaveBeenCalledWith(42);
});
