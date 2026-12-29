/**
 * In-app notification inbox.
 *
 *   GET    /api/notifications            latest + unread count
 *   PATCH  /api/notifications/:id        mark one read
 *   POST   /api/notifications/read-all   mark all read
 *   DELETE /api/notifications/:id        dismiss
 */
import { and, eq, isNull } from "drizzle-orm";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { sendJson } from "../_lib/sideby.js";
import { listNotifications } from "../_lib/notifications.js";
import { bumpInboxSignal } from "../_lib/inbox-signal.js";
import { httpError, methodNotAllowed, queryParam, requireUuidParam, sendRouteError } from "../_lib/route-utils.js";
import { createDbClient } from "../../src/db/index.js";
import { notifications } from "../../src/db/schema.js";

export default async function handler(request: VercelRequest, response: VercelResponse) {
  try {
    const auth = await requireAuth(request);
    const db = createDbClient();
    const sub = queryParam(request, "sub");

    if (sub === "read-all") {
      if (request.method !== "POST") return methodNotAllowed(response, ["POST"]);
      await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.userId, auth.userId), isNull(notifications.readAt)));
      await bumpInboxSignal(auth.userId);
      return sendJson(response, { ok: true });
    }

    if (!queryParam(request, "id")) {
      if (request.method !== "GET") return methodNotAllowed(response, ["GET"]);
      const limit = Number(queryParam(request, "limit") ?? 30);
      const { items, unread } = await listNotifications(db, auth.userId, Number.isFinite(limit) ? limit : 30);
      return sendJson(response, {
        unread,
        notifications: items.map((item) => ({
          id: item.id,
          kind: item.kind,
          title: item.title,
          body: item.body,
          link: item.link,
          read: item.readAt !== null,
          createdAt: item.createdAt.toISOString(),
        })),
      });
    }

    const id = requireUuidParam(request, "id", "Notification");
    const scope = and(eq(notifications.id, id), eq(notifications.userId, auth.userId));
    if (request.method === "PATCH") {
      const updated = await db.update(notifications).set({ readAt: new Date() }).where(scope).returning({ id: notifications.id });
      if (!updated.length) throw httpError(404, "Notification not found.");
      await bumpInboxSignal(auth.userId);
      return sendJson(response, { ok: true });
    }
    if (request.method === "DELETE") {
      const deleted = await db.delete(notifications).where(scope).returning({ id: notifications.id });
      if (!deleted.length) throw httpError(404, "Notification not found.");
      await bumpInboxSignal(auth.userId);
      return sendJson(response, { ok: true });
    }
    return methodNotAllowed(response, ["PATCH", "DELETE"]);
  } catch (error) {
    return sendRouteError(response, error, "Unable to load notifications.");
  }
}
