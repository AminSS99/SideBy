// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import path from "node:path";

const mockShaderInstances: Array<{
  canvasElement: HTMLCanvasElement;
  setSpeed: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}> = [];

vi.mock("@paper-design/shaders", () => {
  class MockShaderMount {
    canvasElement: HTMLCanvasElement;
    setSpeed = vi.fn();
    dispose = vi.fn();

    constructor(parent: HTMLElement) {
      this.canvasElement = document.createElement("canvas");
      parent.appendChild(this.canvasElement);
      mockShaderInstances.push(this);
    }
  }
  return {
    ShaderMount: MockShaderMount,
    LiquidMetalShapes: { none: 0 },
    ShaderFitOptions: { none: 0 },
    getShaderColorFromString: (value: string) => value,
    liquidMetalFragmentShader: "void main(){}",
  };
});

import {
  LiquidMetalButton,
  LIQUID_METAL_TINTS,
} from "@/components/ui/liquid-metal-button";
import {
  MAX_WEBGL_BUTTONS,
  getActiveWebGLSlotCount,
  resetWebGLSlots,
} from "@/components/ui/liquid-metal-registry";
import {
  Land,
  RiseTitle,
  getLandDelay,
  getRiseWordDelay,
} from "@/components/ui/corbel-motion";

function setMatchMedia(reducedMotion: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion: reduce") ? reducedMotion : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("Wave 4 — SideBy LiquidMetalButton & Corbel motion", () => {
  beforeEach(() => {
    mockShaderInstances.length = 0;
    resetWebGLSlots();
    setMatchMedia(false);
  });

  afterEach(() => {
    cleanup();
    resetWebGLSlots();
  });

  it("caps simultaneous active WebGL buttons at MAX_WEBGL_BUTTONS=2 and falls back excess to CSS", async () => {
    const { container } = render(
      <div>
        <LiquidMetalButton mode="webgl" tint="sideby">Action 1</LiquidMetalButton>
        <LiquidMetalButton mode="webgl" tint="sideby">Action 2</LiquidMetalButton>
        <LiquidMetalButton mode="webgl" tint="sideby">Action 3</LiquidMetalButton>
      </div>,
    );

    const buttons = Array.from(container.querySelectorAll("[data-liquid-metal-button]"));
    expect(buttons).toHaveLength(3);
    expect(MAX_WEBGL_BUTTONS).toBe(2);
    expect(getActiveWebGLSlotCount()).toBe(2);
    await waitFor(() => {
      expect(container.querySelectorAll("[data-liquid-metal-canvas]").length).toBe(2);
    });
    expect(buttons.filter((el) => el.getAttribute("data-lm-engine") === "webgl")).toHaveLength(2);
    expect(buttons.filter((el) => el.getAttribute("data-lm-engine") === "css")).toHaveLength(1);
  });

  it("gracefully falls back to CSS and releases slot on webglcontextlost", async () => {
    const { container } = render(
      <LiquidMetalButton mode="webgl" tint="sideby">Install SideBy</LiquidMetalButton>,
    );

    const btn = container.querySelector("[data-liquid-metal-button]") as HTMLElement;
    const canvas = await waitFor(() => {
      const el = container.querySelector("[data-liquid-metal-canvas]") as HTMLCanvasElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    expect(btn.getAttribute("data-lm-engine")).toBe("webgl");

    fireEvent(canvas, new Event("webglcontextlost", { cancelable: true }));
    expect(btn.getAttribute("data-lm-engine")).toBe("css");
    expect(getActiveWebGLSlotCount()).toBe(0);
  });

  it("forces static CSS mode with 0 WebGL canvases under prefers-reduced-motion: reduce", () => {
    setMatchMedia(true);
    const { container } = render(
      <LiquidMetalButton mode="webgl" tint="sideby">Start comparison</LiquidMetalButton>,
    );

    const btn = container.querySelector("[data-liquid-metal-button]") as HTMLElement;
    expect(btn.getAttribute("data-lm-engine")).toBe("css");
    expect(container.querySelectorAll("[data-liquid-metal-canvas]").length).toBe(0);
    expect(getActiveWebGLSlotCount()).toBe(0);
  });

  it("enforces sideby tint tokens, >=44px icon & text targets, Link semantics, and loading/disabled guards", () => {
    const onClick = vi.fn();
    render(
      <MemoryRouter>
        <LiquidMetalButton
          mode="css"
          tint="sideby"
          viewMode="icon"
          to="/compare/react-vs-vue"
          aria-label="Open public comparison"
        />
        <LiquidMetalButton mode="css" tint="sideby" loading onClick={onClick}>
          Installing
        </LiquidMetalButton>
      </MemoryRouter>,
    );

    const link = screen.getByRole("link", { name: "Open public comparison" });
    expect(link.getAttribute("href")).toBe("/compare/react-vs-vue");
    expect(link.className).toContain("h-11");
    expect(link.className).toContain("w-11");
    expect(LIQUID_METAL_TINTS.sideby.focusRingColor).toBe("#facc15");
    expect(LIQUID_METAL_TINTS.sideby.focusRingOffset).toBe("#070605");

    const loadingBtn = screen.getByRole("button", { name: "Installing" }) as HTMLButtonElement;
    expect(loadingBtn.disabled).toBe(true);
    expect(loadingBtn.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(loadingBtn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("renders RiseTitle with descender clearance in full motion and plain heading under reduced motion", () => {
    const { container, unmount } = render(
      <RiseTitle as="h1" text="Welcome back, Amin" className="font-serif" />,
    );
    const animatedH1 = container.querySelector("h1");
    expect(animatedH1?.getAttribute("data-corbel-rise")).toBe("animated");
    expect(container.innerHTML).toContain("pb-[0.14em] -mb-[0.14em]");
    expect(getLandDelay(99, true)).toBeLessThanOrEqual(0.16);
    expect(getLandDelay(99, false)).toBeLessThanOrEqual(0.4);
    expect(getRiseWordDelay(99)).toBeLessThanOrEqual(0.32);
    unmount();

    setMatchMedia(true);
    const { container: reducedContainer } = render(
      <Land i={0}>
        <RiseTitle as="h1" text="Welcome back, Amin" />
      </Land>,
    );
    expect(reducedContainer.querySelector("h1")?.getAttribute("data-corbel-rise")).toBe("plain");
    expect(reducedContainer.querySelector("[data-corbel-land]")?.className).toContain("min-w-0");
  });

  it("removes competing useGSAP from DashboardHome, wires AnimatedCounter, preserves BentoSpotlight/GlowCard/ShimmerText, and layers .lm-btn focus ring", () => {
    const dashboardSrc = readFileSync(
      path.resolve(process.cwd(), "src/pages/app/DashboardHome.tsx"),
      "utf8",
    );
    const cssSrc = readFileSync(
      path.resolve(process.cwd(), "src/globals.css"),
      "utf8",
    );

    expect(dashboardSrc).not.toContain("useGSAP");
    expect(dashboardSrc).not.toContain("gsap.from");
    expect(dashboardSrc).toContain("AnimatedCounter");
    expect(dashboardSrc).toContain("duration={850}");
    expect(dashboardSrc).toContain("BentoSpotlight");
    expect(dashboardSrc).toContain("GlowCard");
    expect(dashboardSrc).toContain("ShimmerText");
    expect(dashboardSrc).toContain('data-motion-owner="corbel"');

    expect(cssSrc).toContain("@layer components");
    expect(cssSrc).toContain(".lm-btn:focus-visible");
    expect(cssSrc).toContain("--lm-focus-ring, #facc15");
    expect(cssSrc).toContain("--lm-focus-offset, #070605");
  });
});
