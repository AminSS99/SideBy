/**
 * GET    /api/push/apns/devices  — list sanitized native iOS devices
 * POST   /api/push/apns/devices  — register/refresh a native iOS device token
 * DELETE /api/push/apns/devices  — remove by token or deviceId (sign-out, web unlink)
 *
 * Tokens are opaque APNs identifiers. Registration works even before APNs
 * credentials are configured so devices are ready when sending is enabled.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../../_lib/auth.js";
import { ensureUserRow } from "../../../_lib/db-auth.js";
import { sendJson } from "../../../_lib/sideby.js";
import { checkRateLimit } from "../../../_lib/rate-limit.js";
import { onDeviceSubscribed } from "../../../_lib/engagement-engine.js";
import {
  DeviceRegistrationSchema,
  DeviceRemovalSchema,
  listUserAppleDevices,
  removeDevice,
  removeDeviceById,
  upsertDevice,
} from "../../../_lib/apns.js";
import { createDbClient } from "../../../../src/db/index.js";

export const config = { runtime: "nodejs", maxDuration: 15 };

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET" && request.method !== "POST" && request.method !== "DELETE") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();

    if (request.method === "GET") {
      const devices = await listUserAppleDevices(db, auth.userId);
      return sendJson(response, { devices });
    }

    const burst = await checkRateLimit("user", auth.userId, "apns-devices", 20);
    if (!burst.allowed) {
      response.setHeader("Retry-After", Math.ceil((burst.resetAt - Date.now()) / 1000).toString());
      return sendJson(response, { error: "Too many requests. Try again shortly." }, 429);
    }

    if (request.method === "DELETE") {
      const deviceIdParam = Array.isArray(request.query?.deviceId) ? request.query.deviceId[0] : request.query?.deviceId;
      const bodyOrQuery = request.body && typeof request.body === "object" && Object.keys(request.body).length > 0
        ? request.body
        : deviceIdParam
          ? { deviceId: deviceIdParam }
          : request.body;
      const parsed = DeviceRemovalSchema.safeParse(bodyOrQuery);
      if (!parsed.success) return sendJson(response, { error: "A valid device token or id is required." }, 400);
      if ("token" in parsed.data) {
        await removeDevice(db, auth.userId, parsed.data.token);
      } else {
        await removeDeviceById(db, auth.userId, parsed.data.deviceId);
      }
      return sendJson(response, { success: true });
    }

    const parsed = DeviceRegistrationSchema.safeParse(request.body);
    if (!parsed.success) return sendJson(response, { error: "A valid device registration is required." }, 400);
    await ensureUserRow(db, auth.userId);
    await upsertDevice(db, auth.userId, parsed.data);
    await onDeviceSubscribed(db, auth.userId).catch(() => undefined);
    return sendJson(response, { success: true });
  } catch (error) {
    const status = error instanceof Error && "statusCode" in error ? (error as Error & { statusCode: number }).statusCode : 500;
    return sendJson(response, { error: status === 500 ? "Unable to update device registration." : (error as Error).message }, status);
  }
}
