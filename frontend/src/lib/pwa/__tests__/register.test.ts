// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import type * as safeStorage from "@/lib/safe-storage";

// Reloads are observed, never performed, in unit tests.
const { reloadSpy } = vi.hoisted(() => ({ reloadSpy: vi.fn() }));
vi.mock("@/lib/safe-storage", async (importOriginal) => {
  const actual = await importOriginal<typeof safeStorage>();
  return { ...actual, reloadPage: reloadSpy };
});

import { PwaUpdateStore, pwaUpdates, initServiceWorker, forceRegisterForTests, resetPwaUpdatesForTests } from "../register";

describe("service worker registration", () => {
  beforeEach(() => {
    resetPwaUpdatesForTests();
    vi.restoreAllMocks();
    reloadSpy.mockClear();
  });

  afterEach(() => {
    resetPwaUpdatesForTests();
  });

  it("resolves the PWA registration adapter through the test boundary", async () => {
    const adapter = await import("virtual:pwa-register");
    expect(typeof adapter.registerSW).toBe("function");
  });

  it("is a safe no-op outside production builds", async () => {
    // Vitest runs with import.meta.env.PROD === false.
    await expect(initServiceWorker()).resolves.toBeUndefined();
    expect(pwaUpdates.updateServiceWorker).toBeNull();
  });

  it("leaves the app shell usable when registration state is absent", async () => {
    // No worker registered and nothing dirty: update falls back to reload
    // semantics only when asked — mere absence must not throw.
    expect(pwaUpdates.needRefresh).toBe(false);
    expect(pwaUpdates.offlineReady).toBe(false);
    expect(() => pwaUpdates.dismissUpdate()).not.toThrow();
  });

  it("activates the registered worker on update and reloads explicitly", async () => {
    const worker = vi.fn().mockResolvedValue(undefined);
    forceRegisterForTests(() => worker);
    const applied = await pwaUpdates.applyUpdate();
    expect(applied).toBe(true);
    expect(worker).toHaveBeenCalledWith(true);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it("reports update activation failures without throwing", async () => {
    const worker = vi.fn().mockRejectedValue(new Error("activation failed"));
    forceRegisterForTests(() => worker);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const applied = await pwaUpdates.applyUpdate();
      expect(applied).toBe(false);
      expect(reloadSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});


describe("update handoff", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    reloadSpy.mockClear();
    vi.restoreAllMocks();
  });

  it("observes a controller handoff during activation without a timeout", async () => {
    vi.useFakeTimers();
    const serviceWorker = Object.assign(new EventTarget(), { controller: {} });
    vi.stubGlobal("navigator", { serviceWorker });
    const store = new PwaUpdateStore();
    store.updateServiceWorker = vi.fn(async () => {
      serviceWorker.controller = {};
      serviceWorker.dispatchEvent(new Event("controllerchange"));
    });
    const applying = store.applyUpdate();
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(reloadSpy).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      await vi.runAllTimersAsync();
      await applying;
    }
  });

  it("coalesces overlapping update and discard requests into one reload", async () => {
    const store = new PwaUpdateStore();
    let activate!: () => void;
    const activation = new Promise<void>((resolve) => { activate = resolve; });
    store.updateServiceWorker = vi.fn(() => activation);
    const first = store.applyUpdate();
    const second = store.forceApplyUpdate();
    activate();
    await Promise.all([first, second]);
    expect(store.updateServiceWorker).toHaveBeenCalledTimes(1);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it("keeps the current page until a different worker controls it", async () => {
    vi.useFakeTimers();
    const serviceWorker = Object.assign(new EventTarget(), { controller: {} });
    vi.stubGlobal("navigator", { serviceWorker });
    const store = new PwaUpdateStore();
    store.updateServiceWorker = vi.fn().mockResolvedValue(undefined);
    const applying = store.applyUpdate();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(reloadSpy).not.toHaveBeenCalled();
    serviceWorker.controller = {};
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    expect(await applying).toBe(true);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cleans up the controller listener when activation fails, allowing retry", async () => {
    vi.useFakeTimers();
    const serviceWorker = Object.assign(new EventTarget(), { controller: {} });
    const removeListener = vi.spyOn(serviceWorker, "removeEventListener");
    vi.stubGlobal("navigator", { serviceWorker });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = new PwaUpdateStore();
    store.updateServiceWorker = vi.fn().mockRejectedValueOnce(new Error("offline")).mockImplementationOnce(async () => {
      serviceWorker.controller = {};
      serviceWorker.dispatchEvent(new Event("controllerchange"));
    });
    expect(await store.applyUpdate()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalledWith("controllerchange", expect.any(Function));
    const retry = store.applyUpdate();
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(reloadSpy).toHaveBeenCalledTimes(1);
    } finally {
      await vi.runAllTimersAsync();
      await retry;
    }
  });
});
