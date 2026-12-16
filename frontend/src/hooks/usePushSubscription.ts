import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import {
  detectPushSupport,
  enablePushOnThisDevice,
  fetchPushStatus,
  getCurrentSubscription,
  setDevicePushPref,
  type NativeAppleDevice,
} from "@/lib/pwa/push-sync";

export { detectPushSupport };

export type PushPermissionState = "unsupported" | "default" | "granted" | "denied";

interface SubscribeResponse {
  subscription?: { endpoint: string };
  removed?: number;
  sent?: number;
  failed?: number;
  error?: string;
}

interface UsePushSubscriptionState {
  permission: PushPermissionState;
  /** Current device has an active browser subscription… */
  subscribed: boolean;
  /** …that is also registered server-side. */
  registeredOnServer: boolean;
  deviceCount: number;
  nativeDevices: NativeAppleDevice[];
  apnsConfigured: boolean;
  /** Server has VAPID keys and can deliver pushes. */
  configured: boolean;
  isLoading: boolean;
  isWorking: boolean;
  error: string | null;
  enableNotifications: () => Promise<void>;
  disableThisDevice: () => Promise<void>;
  disableAllDevices: () => Promise<void>;
  sendTestNotification: () => Promise<void>;
  unlinkNativeDevice: (deviceId: string) => Promise<boolean>;
  refreshStatus: () => Promise<void>;
}

/** Best-effort cleanup used on logout so this device stops receiving pushes for the account. */
export async function unsubscribeCurrentDevice(): Promise<void> {
  try {
    const subscription = await getCurrentSubscription();
    if (!subscription) return;

    await apiFetch(buildApiUrl("/api/push/unsubscribe"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    await subscription.unsubscribe();
  } catch {
    // Logout must never be blocked by push cleanup.
  }
}

export function usePushSubscription(
  enabled: boolean,
  userId: string | null = null,
): UsePushSubscriptionState {
  const [permission, setPermission] = useState<PushPermissionState>(() =>
    detectPushSupport() ? (Notification.permission as PushPermissionState) : "unsupported",
  );
  const [subscribed, setSubscribed] = useState(false);
  const [registeredOnServer, setRegisteredOnServer] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [nativeDevices, setNativeDevices] = useState<NativeAppleDevice[]>([]);
  const [apnsConfigured, setApnsConfigured] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshStatus = useCallback(async () => {
    const supported = detectPushSupport();
    setPermission(supported ? (Notification.permission as PushPermissionState) : "unsupported");

    try {
      const data = await fetchPushStatus();
      if (!mountedRef.current) return;
      if (!data) throw new Error("Unable to load notification settings.");

      setConfigured(data.configured);
      setApnsConfigured(Boolean(data.apnsConfigured));
      setDeviceCount(data.devices?.length ?? 0);
      setNativeDevices(Array.isArray(data.nativeDevices) ? data.nativeDevices : []);

      if (supported) {
        const current = await getCurrentSubscription();
        if (!mountedRef.current) return;
        setSubscribed(!!current);
        setRegisteredOnServer(
          !!current && (data.devices ?? []).some((device) => device.endpoint === current.endpoint),
        );
      }
    } catch (statusError) {
      if (!mountedRef.current) return;
      setError(
        statusError instanceof Error ? statusError.message : "Unable to load notification settings.",
      );
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void refreshStatus();
  }, [enabled, refreshStatus]);

  // React to the user changing permission outside our controls (system
  // settings, browser site settings) when they come back to the app.
  useEffect(() => {
    if (!detectPushSupport() || typeof Notification === "undefined") return;
    const sync = () => {
      if (document.visibilityState !== "visible") return;
      setPermission((current) => {
        const live = Notification.permission as PushPermissionState;
        return live === current ? current : live;
      });
    };
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  /**
   * Explicit user intent only: permission is requested here (Settings) or in
   * the installed-app prompt, never automatically.
   */
  const enableNotifications = useCallback(async () => {
    setError(null);
    setIsWorking(true);
    try {
      const result = await enablePushOnThisDevice(userId);
      if (detectPushSupport()) setPermission(Notification.permission as PushPermissionState);
      if (!result.ok) {
        setError(result.message);
        if (result.reason === "server") {
          toast.error("Could not enable notifications", { description: result.message });
          void refreshStatus();
        }
        return;
      }

      setSubscribed(true);
      setRegisteredOnServer(true);
      void refreshStatus();
      toast.success("Notifications enabled", {
        description: "We'll alert you when research completes or needs attention.",
      });
    } finally {
      if (mountedRef.current) setIsWorking(false);
    }
  }, [refreshStatus, userId]);

  const disableThisDevice = useCallback(async () => {
    setIsWorking(true);
    setError(null);
    try {
      const subscription = await getCurrentSubscription();
      if (subscription) {
        await apiFetch(buildApiUrl("/api/push/unsubscribe"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        }).catch(() => undefined);
        await subscription.unsubscribe().catch(() => undefined);
      }
      setDevicePushPref(userId, "off");
      setSubscribed(false);
      setRegisteredOnServer(false);
      setDeviceCount((count) => Math.max(0, count - 1));
      toast.success("Notifications disabled on this device.");
      void refreshStatus();
    } finally {
      setIsWorking(false);
    }
  }, [refreshStatus, userId]);

  const disableAllDevices = useCallback(async () => {
    setIsWorking(true);
    setError(null);
    try {
      const response = await apiFetch(buildApiUrl("/api/push/unsubscribe"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (!response.ok) {
        throw new Error("Unable to disable notifications everywhere.");
      }
      const subscription = await getCurrentSubscription();
      await subscription?.unsubscribe().catch(() => undefined);
      setDevicePushPref(userId, "off");
      setSubscribed(false);
      setRegisteredOnServer(false);
      setDeviceCount(0);
      setNativeDevices([]);
      toast.success("Notifications disabled on all devices.");
      void refreshStatus();
    } catch (disableAllError) {
      setError(disableAllError instanceof Error ? disableAllError.message : "Something went wrong.");
    } finally {
      setIsWorking(false);
    }
  }, [refreshStatus, userId]);

  const sendTestNotification = useCallback(async () => {
    setIsWorking(true);
    setError(null);
    try {
      const response = await apiFetch(buildApiUrl("/api/push/test"), { method: "POST" });
      const data = (await response.json()) as SubscribeResponse;
      if (!response.ok) {
        throw new Error(data.error || "Test notification failed.");
      }
      toast.success(`Test sent to ${data.sent ?? 0} device(s).`, {
        description: "Look for the message labeled [SideBy Test].",
      });
    } catch (testError) {
      const message =
        testError instanceof Error ? testError.message : "Unable to send test notification.";
      setError(message);
      toast.error("Test failed", { description: message });
    } finally {
      setIsWorking(false);
    }
  }, []);

  const unlinkNativeDevice = useCallback(async (deviceId: string): Promise<boolean> => {
    try {
      const res = await apiFetch(buildApiUrl("/api/push/apns/devices"), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      if (!res.ok) return false;
      setNativeDevices((prev) => prev.filter((item) => item.id !== deviceId));
      return true;
    } catch {
      return false;
    }
  }, []);

  return {
    permission,
    subscribed,
    registeredOnServer,
    deviceCount,
    nativeDevices,
    apnsConfigured,
    configured,
    isLoading,
    isWorking,
    error,
    enableNotifications,
    disableThisDevice,
    disableAllDevices,
    sendTestNotification,
    unlinkNativeDevice,
    refreshStatus,
  };
}
