import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdkMock = vi.hoisted(() => {
  const capture = vi.fn();
  const flush = vi.fn(async () => {});
  const shutdown = vi.fn(async () => {});
  const ctor = vi.fn();
  return { capture, flush, shutdown, ctor };
});

vi.mock("posthog-node", () => ({
  PostHog: class MockPostHog {
    constructor(apiKey: string, options: Record<string, unknown>) {
      sdkMock.ctor(apiKey, options);
    }
    capture = sdkMock.capture;
    flush = sdkMock.flush;
    shutdown = sdkMock.shutdown;
  },
}));

vi.mock("@vercel/functions", () => ({
  waitUntil: vi.fn((promise: Promise<unknown>) => promise),
}));

vi.mock("../log.js", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe("PostHog server analytics connection & telemetry", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      VERCEL_ENV: "production",
    };
    delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
    delete process.env.VITE_POSTHOG_KEY;
    delete process.env.POSTHOG_KEY;
    delete process.env.NEXT_PUBLIC_POSTHOG_HOST;
    delete process.env.VITE_POSTHOG_HOST;
    delete process.env.POSTHOG_HOST;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("reads server POSTHOG_KEY and POSTHOG_HOST and normalizes EU UI domains", async () => {
    process.env.POSTHOG_KEY = "phc_server_key";
    process.env.POSTHOG_HOST = "https://eu.posthog.com/";

    const { captureServerEvent, shutdownAnalytics } = await import("../analytics.js");
    captureServerEvent("user_1", "comparison_created", { query: "React vs Vue" });

    expect(sdkMock.ctor).toHaveBeenCalledWith(
      "phc_server_key",
      expect.objectContaining({
        host: "https://eu.i.posthog.com",
        flushAt: 1,
        flushInterval: 0,
      }),
    );
    expect(sdkMock.capture).toHaveBeenCalledWith({
      distinctId: "user_1",
      event: "comparison_created",
      properties: { query: "React vs Vue" },
    });
    expect(sdkMock.flush).toHaveBeenCalled();

    await shutdownAnalytics();
    expect(sdkMock.shutdown).toHaveBeenCalled();
  });

  it("defaults server host cleanly when POSTHOG_KEY is configured without POSTHOG_HOST", async () => {
    process.env.POSTHOG_KEY = "phc_key_only";

    const { captureServerEvent } = await import("../analytics.js");
    captureServerEvent("user_2", "web_search_performed");

    expect(sdkMock.ctor).toHaveBeenCalledWith(
      "phc_key_only",
      expect.objectContaining({ host: "https://us.i.posthog.com" }),
    );
  });

  it("stays disabled on Vercel preview deployments and swallows flush rejections", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.POSTHOG_KEY = "phc_preview";
    const { captureServerEvent } = await import("../analytics.js");
    captureServerEvent("user_3", "ignored_event");
    expect(sdkMock.ctor).not.toHaveBeenCalled();

    vi.resetModules();
    process.env.VERCEL_ENV = "production";
    sdkMock.flush.mockRejectedValueOnce(new Error("network down"));
    const mod = await import("../analytics.js");
    expect(() => mod.captureServerEvent("user_3", "comparison_created")).not.toThrow();
  });
});
