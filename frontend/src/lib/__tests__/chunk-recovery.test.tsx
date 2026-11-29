// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type * as safeStorage from "@/lib/safe-storage";

const { reloadSpy } = vi.hoisted(() => ({ reloadSpy: vi.fn() }));
vi.mock("@/lib/safe-storage", async (importOriginal) => {
  const actual = await importOriginal<typeof safeStorage>();
  return { ...actual, reloadPage: reloadSpy };
});

import GlobalErrorBoundary from "@/components/ErrorBoundary";
import {
  installChunkRecovery,
  isChunkLoadError,
  resetChunkRecoveryForTests,
  shouldDropRecoveredChunkError,
} from "../chunk-recovery";
import { CHUNK_RELOAD_GUARD_KEY } from "@/lib/safe-storage";

const SAFARI_CHUNK = "Importing a module script failed.";
const VITE_CSS = "Unable to preload CSS for /assets/Pricing-JgRYtGw6.css";

function Boom({ message }: { message: string }): React.JSX.Element {
  throw new TypeError(message);
}

describe("stale-deploy chunk recovery", () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    reloadSpy.mockClear();
    sessionStorage.clear();
    resetChunkRecoveryForTests();
    consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
  });

  afterEach(() => {
    cleanup();
    consoleSpy.mockRestore();
    sessionStorage.clear();
  });

  it("recognises every browser's wording, not ordinary errors", () => {
    for (const message of [
      SAFARI_CHUNK,
      VITE_CSS,
      "Failed to fetch dynamically imported module: https://sideby.ink/assets/ComparisonsPage-n9XAwUnA.js",
      "error loading dynamically imported module",
    ]) {
      expect(isChunkLoadError(new TypeError(message))).toBe(true);
    }
    expect(isChunkLoadError(new Error("ordinary render failure"))).toBe(false);
    expect(isChunkLoadError(new TypeError("Load failed"))).toBe(false);
  });

  it("reloads once when Safari fails to import a lazy route chunk (SIDEBY-C)", () => {
    render(
      <MemoryRouter>
        <GlobalErrorBoundary>
          <Boom message={SAFARI_CHUNK} />
        </GlobalErrorBoundary>
      </MemoryRouter>,
    );

    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY)).toBe("true");
    expect(shouldDropRecoveredChunkError(new TypeError(SAFARI_CHUNK))).toBe(true);
    expect(shouldDropRecoveredChunkError(new Error("ordinary render failure"))).toBe(false);
  });

  it("recovers from vite:preloadError for CSS and prevents Vite from throwing (SIDEBY-8)", () => {
    const uninstall = installChunkRecovery(window);
    const event = new Event("vite:preloadError", { cancelable: true }) as Event & { payload?: unknown };
    event.payload = new Error(VITE_CSS);

    window.dispatchEvent(event);
    uninstall();

    expect(event.defaultPrevented).toBe(true);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it("never reloads twice in one tab session (loop guard)", () => {
    sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, "true");
    const uninstall = installChunkRecovery(window);
    const event = new Event("vite:preloadError", { cancelable: true }) as Event & { payload?: unknown };
    event.payload = new Error(VITE_CSS);

    window.dispatchEvent(event);
    uninstall();

    expect(event.defaultPrevented).toBe(false);
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(shouldDropRecoveredChunkError(new Error(VITE_CSS))).toBe(false);
  });

  it("does not reload while offline", () => {
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true });
    render(
      <MemoryRouter>
        <GlobalErrorBoundary>
          <Boom message={SAFARI_CHUNK} />
        </GlobalErrorBoundary>
      </MemoryRouter>,
    );
    expect(reloadSpy).not.toHaveBeenCalled();
  });
});
