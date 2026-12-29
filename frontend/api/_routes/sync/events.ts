/**
 * GET /api/sync/events
 * Cross-device sync cursor & optional SSE delta stream (Web <-> Native iOS).
 *
 * - Default (JSON): returns `{ seq, serverTime, events }` for events after `since`.
 * - SSE (`?stream=1`): streams incremental sync events up to 22 seconds and ends
 *   with an `event: reconnect` hint so serverless limits are respected cleanly.
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../../_lib/auth.js";
import { checkRateLimit } from "../../_lib/rate-limit.js";
import { listUserSyncEvents, type SyncEvent } from "../../_lib/sync-bus.js";
import { readInboxSignal } from "../../_lib/inbox-signal.js";
import { sendJson } from "../../_lib/sideby.js";

export const config = {
  runtime: "nodejs",
  maxDuration: 30,
};

const STREAM_WINDOW_MS = 22_000;
const POLL_INTERVAL_MS = 2_000;
const KEEPALIVE_EVERY_MS = 10_000;

function parseSinceCursor(request: VercelRequest): number {
  const queryVal = Array.isArray(request.query?.since)
    ? request.query.since[0]
    : request.query?.since;
  const lastEventId = request.headers?.["last-event-id"];
  const headerVal = Array.isArray(lastEventId) ? lastEventId[0] : lastEventId;
  const raw = (queryVal ?? headerVal ?? "0").trim();
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

const delay = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

function writeSseEvent(response: VercelResponse, event: SyncEvent) {
  response.write(`id: ${event.seq}\n`);
  response.write(`event: sync\n`);
  response.write(`data: ${JSON.stringify(event)}\n\n`);
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "GET") {
    return sendJson(response, { error: "Method not allowed" }, 405);
  }

  try {
    const auth = await requireAuth(request);
    const burst = await checkRateLimit("user", auth.userId, "sync-events", 120);
    if (!burst.allowed) {
      response.setHeader("Retry-After", Math.ceil((burst.resetAt - Date.now()) / 1000).toString());
      return sendJson(response, { error: "Too many sync requests. Try again shortly." }, 429);
    }

    let cursor = parseSinceCursor(request);
    const streamParam = Array.isArray(request.query?.stream)
      ? request.query.stream[0]
      : request.query?.stream;
    const acceptHeader = String(request.headers?.accept || "");
    const wantsStream = streamParam === "1" || streamParam === "true" || acceptHeader.includes("text/event-stream");

    if (!wantsStream) {
      const [snapshot, inbox] = await Promise.all([
        listUserSyncEvents(auth.userId, cursor),
        readInboxSignal(auth.userId),
      ]);
      response.setHeader("Cache-Control", "no-store");
      return sendJson(response, { ...snapshot, inbox });
    }

    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-cache, no-transform");
    response.setHeader("Connection", "keep-alive");
    response.setHeader("X-Accel-Buffering", "no");

    const controller = new AbortController();
    request.on?.("close", () => controller.abort());

    const initial = await listUserSyncEvents(auth.userId, cursor);
    cursor = initial.reset ? initial.seq : Math.max(cursor, initial.seq);
    response.write(
      `event: ready\ndata: ${JSON.stringify({ seq: cursor, reset: initial.reset, serverTime: initial.serverTime })}\n\n`,
    );
    for (const evt of initial.events) {
      writeSseEvent(response, evt);
      cursor = Math.max(cursor, evt.seq);
    }

    const startedAt = Date.now();
    let lastKeepalive = Date.now();

    while (!controller.signal.aborted && Date.now() - startedAt < STREAM_WINDOW_MS) {
      await delay(POLL_INTERVAL_MS, controller.signal);
      if (controller.signal.aborted) break;

      const delta = await listUserSyncEvents(auth.userId, cursor);
      if (delta.reset) {
        cursor = delta.seq;
      }
      for (const evt of delta.events) {
        writeSseEvent(response, evt);
        cursor = Math.max(cursor, evt.seq);
      }

      if (Date.now() - lastKeepalive >= KEEPALIVE_EVERY_MS) {
        response.write(`: keepalive ${Date.now()}\n\n`);
        lastKeepalive = Date.now();
      }
    }

    if (!controller.signal.aborted) {
      response.write(`event: reconnect\ndata: ${JSON.stringify({ seq: cursor })}\n\n`);
    }
    response.end();
  } catch (error) {
    const status =
      error instanceof Error && "statusCode" in error
        ? (error as Error & { statusCode: number }).statusCode
        : 500;
    return sendJson(
      response,
      { error: status < 500 && error instanceof Error ? error.message : "Unable to load sync events." },
      status,
    );
  }
}
