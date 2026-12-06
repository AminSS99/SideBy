// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiFetchMock } = vi.hoisted(() => ({ apiFetchMock: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch: apiFetchMock }));
vi.mock("@/config/env", () => ({
  buildApiUrl: (path: string) => path,
  envConfig: { vapidPublicKey: "" },
}));

import {
  enablePushOnThisDevice,
  getDevicePushPref,
  getPushAvailability,
  isPromptSnoozed,
  PROMPT_SNOOZE_MS,
  setDevicePushPref,
  snoozePrompt,
  syncPushSubscription,
} from "../push-sync";

// A valid 65-byte uncompressed P-256 point, base64url encoded.
const VAPID_KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

interface FakeSubscription {
  endpoint: string;
  options: { applicationServerKey: ArrayBuffer | null };
  toJSON: () => unknown;
  unsubscribe: ReturnType<typeof vi.fn>;
}

function makeSubscription(endpoint = "https://push.example/abc"): FakeSubscription {
  return {
    endpoint,
    options: { applicationServerKey: null },
    toJSON: () => ({ endpoint, keys: { p256dh: "p".repeat(20), auth: "a".repeat(10) } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
}

let currentSubscription: FakeSubscription | null;
const subscribeMock = vi.fn();

function installPushEnvironment(permission: NotificationPermission) {
  const registration = {
    pushManager: {
      getSubscription: vi.fn(async () => currentSubscription),
      subscribe: subscribeMock,
    },
  };
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "serviceWorker", {
    value: {
      getRegistration: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
    },
    configurable: true,
  });
  (window as unknown as { PushManager: unknown }).PushManager = function PushManager() {};
  const NotificationStub = Object.assign(function Notification() {}, {
    permission,
    requestPermission: vi.fn(async () => NotificationStub.permission),
  });
  (window as unknown as { Notification: unknown }).Notification = NotificationStub;
  (globalThis as unknown as { Notification: unknown }).Notification = NotificationStub;
  return NotificationStub;
}

function mockServer(devices: string[] = []) {
  apiFetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/push/status") {
      return new Response(
        JSON.stringify({
          configured: true,
          publicVapidKey: VAPID_KEY,
          devices: devices.map((endpoint) => ({ endpoint })),
        }),
        { status: 200 },
      );
    }
    if (url === "/api/push/subscribe") return new Response("{}", { status: 201 });
    return new Response("{}", { status: 404 });
  });
}

const subscribeCalls = () =>
  apiFetchMock.mock.calls.filter(([url]) => url === "/api/push/subscribe").length;

describe("push-sync", () => {
  beforeEach(() => {
    window.localStorage.clear();
    apiFetchMock.mockReset();
    subscribeMock.mockReset();
    currentSubscription = null;
    subscribeMock.mockImplementation(async () => {
      currentSubscription = makeSubscription();
      return currentSubscription;
    });
  });

  afterEach(() => {
    delete (window as unknown as { PushManager?: unknown }).PushManager;
  });

  describe("availability", () => {
    it("asks iOS Safari tabs to install instead of reporting unsupported", () => {
      delete (window as unknown as { PushManager?: unknown }).PushManager;
      const ua = vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
      );
      expect(getPushAvailability()).toBe("ios-needs-install");
      ua.mockRestore();
    });

    it("reports supported when the Push API is present", () => {
      installPushEnvironment("default");
      expect(getPushAvailability()).toBe("supported");
    });
  });

  describe("consent + snooze storage", () => {
    it("stores consent per account", () => {
      setDevicePushPref("user_a", "on");
      setDevicePushPref("user_b", "off");
      expect(getDevicePushPref("user_a")).toBe("on");
      expect(getDevicePushPref("user_b")).toBe("off");
      expect(getDevicePushPref("user_c")).toBeNull();
    });

    it("snoozes the prompt for two weeks", () => {
      const now = 1_000_000_000_000;
      snoozePrompt(now);
      expect(isPromptSnoozed(now + PROMPT_SNOOZE_MS - 1)).toBe(true);
      expect(isPromptSnoozed(now + PROMPT_SNOOZE_MS + 1)).toBe(false);
    });
  });

  describe("syncPushSubscription", () => {
    it("never re-subscribes an account that turned notifications off", async () => {
      installPushEnvironment("granted");
      mockServer();
      setDevicePushPref("user_a", "off");
      expect(await syncPushSubscription("user_a")).toBe("skipped");
      expect(subscribeMock).not.toHaveBeenCalled();
      expect(apiFetchMock).not.toHaveBeenCalled();
    });

    it("does not silently subscribe an account that never opted in", async () => {
      installPushEnvironment("granted");
      mockServer();
      expect(await syncPushSubscription("user_b")).toBe("skipped");
      expect(subscribeMock).not.toHaveBeenCalled();
    });

    it("re-subscribes an opted-in account after sign-out removed the subscription", async () => {
      installPushEnvironment("granted");
      mockServer();
      setDevicePushPref("user_a", "on");
      expect(await syncPushSubscription("user_a")).toBe("synced");
      expect(subscribeMock).toHaveBeenCalledTimes(1);
      expect(subscribeCalls()).toBe(1);
    });

    it("adopts an existing subscription and registers it when the server lost it", async () => {
      installPushEnvironment("granted");
      mockServer();
      currentSubscription = makeSubscription();
      expect(await syncPushSubscription("user_a")).toBe("synced");
      expect(subscribeMock).not.toHaveBeenCalled();
      expect(subscribeCalls()).toBe(1);
      expect(getDevicePushPref("user_a")).toBe("on");
    });

    it("skips the network write when the server already knows the device", async () => {
      installPushEnvironment("granted");
      currentSubscription = makeSubscription();
      mockServer([currentSubscription.endpoint]);
      expect(await syncPushSubscription("user_a")).toBe("synced");
      expect(subscribeCalls()).toBe(0);
    });

    it("does nothing without granted permission", async () => {
      installPushEnvironment("default");
      mockServer();
      setDevicePushPref("user_a", "on");
      expect(await syncPushSubscription("user_a")).toBe("skipped");
    });
  });

  describe("enablePushOnThisDevice", () => {
    it("subscribes, registers on the server and records consent", async () => {
      const notification = installPushEnvironment("default");
      notification.requestPermission.mockImplementation(async () => {
        notification.permission = "granted";
        return "granted";
      });
      mockServer();
      const result = await enablePushOnThisDevice("user_a");
      expect(result.ok).toBe(true);
      expect(subscribeCalls()).toBe(1);
      expect(getDevicePushPref("user_a")).toBe("on");
    });

    it("reports a denied permission without subscribing", async () => {
      const notification = installPushEnvironment("default");
      notification.requestPermission.mockResolvedValue("denied");
      mockServer();
      const result = await enablePushOnThisDevice("user_a");
      expect(result).toMatchObject({ ok: false, reason: "denied" });
      expect(subscribeMock).not.toHaveBeenCalled();
    });
  });
});
