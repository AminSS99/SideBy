/**
 * Desktop <-> iPhone instant QR handoff token & ephemeral KV ticket store.
 *
 * - Tokens are short HMAC-SHA256-signed strings (`<ticketId>.<sig>`) so QR codes
 *   stay clean, fast to scan, and tamper-resistant.
 * - Claiming a ticket ALWAYS requires authenticated Clerk ownership matching the
 *   creator's `userId` (never bearer-less privilege escalation).
 */
import crypto from "node:crypto";
import { z } from "zod";
import { redisGet, redisSet } from "./redis.js";
import { publishUserSyncEvent } from "./sync-bus.js";

export const HANDOFF_TTL_SECONDS = 600; // 10 minutes
const HANDOFF_KEY_PREFIX = "sideby:handoff:";
const APP_URL = (process.env.VITE_APP_URL || "https://sideby.ink").replace(/\/+$/, "");

const isProductionRuntime = () =>
  process.env.VERCEL === "1" || process.env.NODE_ENV === "production";

function resolveHandoffSecret(): string {
  const secret =
    process.env.HANDOFF_SIGNING_SECRET?.trim() ||
    process.env.CLERK_SECRET_KEY?.trim() ||
    "";
  if (secret) return secret;
  if (isProductionRuntime()) {
    throw Object.assign(new Error("Handoff signing secret is not configured."), {
      statusCode: 503,
    });
  }
  return "sideby-dev-handoff-secret";
}

export const HandoffTargetSchema = z.enum(["comparison", "compose", "library", "account"]);
export type HandoffTarget = z.infer<typeof HandoffTargetSchema>;

export const HandoffSourceSchema = z.enum(["web", "ios"]);
export type HandoffSource = z.infer<typeof HandoffSourceSchema>;

export const HandoffWeightsSchema = z
  .record(z.string().trim().min(1).max(80), z.number().min(0).max(10))
  .refine((value) => Object.keys(value).length <= 20, { message: "Too many weights." });

export const CreateHandoffSchema = z.object({
  target: HandoffTargetSchema.default("comparison"),
  comparisonId: z.string().uuid().optional(),
  slug: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  query: z.string().trim().min(1).max(400).optional(),
  weights: HandoffWeightsSchema.optional(),
  workspaceId: z.string().uuid().optional(),
  sourceDevice: HandoffSourceSchema.default("web"),
});

export const ClaimHandoffSchema = z.object({
  token: z.string().trim().min(10).max(200),
  deviceName: z.string().trim().min(1).max(80).optional(),
  platform: HandoffSourceSchema.optional(),
});

export interface HandoffTicket {
  id: string;
  userId: string;
  target: HandoffTarget;
  comparisonId?: string;
  slug?: string;
  query?: string;
  weights?: Record<string, number>;
  workspaceId?: string;
  sourceDevice: HandoffSource;
  status: "pending" | "claimed";
  createdAt: string;
  expiresAt: string;
  claimedAt?: string | null;
  claimedDevice?: string | null;
}

const ticketKey = (ticketId: string) => `${HANDOFF_KEY_PREFIX}${ticketId}`;

function computeHmac(ticketId: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(`handoff:${ticketId}`).digest("base64url");
}

export function signHandoffToken(ticketId: string, secret: string = resolveHandoffSecret()): string {
  return `${ticketId}.${computeHmac(ticketId, secret)}`;
}

export function verifyHandoffToken(
  token: string,
  secret: string = resolveHandoffSecret(),
): { ticketId: string } | null {
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [ticketId, providedSig] = parts;
  if (!/^[0-9a-f-]{16,64}$/i.test(ticketId) || !/^[A-Za-z0-9_-]{16,128}$/.test(providedSig)) {
    return null;
  }
  const expectedSig = computeHmac(ticketId, secret);
  const left = Buffer.from(providedSig);
  const right = Buffer.from(expectedSig);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
    return null;
  }
  return { ticketId };
}

export function buildHandoffUrls(token: string) {
  const encoded = encodeURIComponent(token);
  return {
    webUrl: `${APP_URL}/handoff/${encoded}`,
    nativeUrl: `sideby://handoff/${encoded}`,
  };
}

export async function createHandoffTicket(
  userId: string,
  input: z.infer<typeof CreateHandoffSchema>,
  now: Date = new Date(),
): Promise<{
  ticket: HandoffTicket;
  token: string;
  webUrl: string;
  nativeUrl: string;
}> {
  const id = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + HANDOFF_TTL_SECONDS * 1000).toISOString();
  const ticket: HandoffTicket = {
    id,
    userId,
    target: input.target,
    ...(input.comparisonId ? { comparisonId: input.comparisonId } : {}),
    ...(input.slug ? { slug: input.slug } : {}),
    ...(input.query ? { query: input.query } : {}),
    ...(input.weights && Object.keys(input.weights).length > 0 ? { weights: input.weights } : {}),
    ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
    sourceDevice: input.sourceDevice,
    status: "pending",
    createdAt: now.toISOString(),
    expiresAt,
    claimedAt: null,
    claimedDevice: null,
  };

  await redisSet(ticketKey(id), ticket, HANDOFF_TTL_SECONDS);
  const token = signHandoffToken(id);
  const urls = buildHandoffUrls(token);
  return { ticket, token, ...urls };
}

export async function getHandoffTicket(
  ticketId: string,
  userId: string,
  now: Date = new Date(),
): Promise<HandoffTicket | null> {
  const ticket = await redisGet<HandoffTicket>(ticketKey(ticketId));
  if (!ticket) return null;
  if (ticket.userId !== userId) {
    throw Object.assign(new Error("Forbidden"), { statusCode: 403 });
  }
  if (now.getTime() > new Date(ticket.expiresAt).getTime()) {
    return null;
  }
  return ticket;
}

export async function claimHandoffTicket(params: {
  token: string;
  userId: string;
  deviceName?: string;
  platform?: HandoffSource;
  now?: Date;
}) {
  const verified = verifyHandoffToken(params.token);
  if (!verified) {
    throw Object.assign(new Error("Invalid or tampered handoff link."), { statusCode: 400 });
  }

  const now = params.now ?? new Date();
  const ticket = await redisGet<HandoffTicket>(ticketKey(verified.ticketId));
  if (!ticket || now.getTime() > new Date(ticket.expiresAt).getTime()) {
    throw Object.assign(new Error("This handoff link has expired."), { statusCode: 404 });
  }
  if (ticket.userId !== params.userId) {
    throw Object.assign(new Error("This handoff link belongs to another SideBy account."), { statusCode: 403 });
  }

  const claimedAt = ticket.claimedAt ?? now.toISOString();
  const claimedDevice =
    params.deviceName?.trim() ||
    ticket.claimedDevice ||
    (params.platform === "ios" ? "iPhone" : "Web browser");

  const updated: HandoffTicket = {
    ...ticket,
    status: "claimed",
    claimedAt,
    claimedDevice,
  };

  const remainingTtl = Math.max(30, Math.ceil((new Date(ticket.expiresAt).getTime() - now.getTime()) / 1000));
  await redisSet(ticketKey(ticket.id), updated, remainingTtl);

  await publishUserSyncEvent(params.userId, {
    type: "handoff.claimed",
    entityId: ticket.id,
    source: params.platform ?? (ticket.sourceDevice === "web" ? "ios" : "web"),
    meta: {
      target: ticket.target,
      ...(ticket.comparisonId ? { comparisonId: ticket.comparisonId } : {}),
    },
  });

  return {
    ticketId: updated.id,
    target: updated.target,
    comparisonId: updated.comparisonId ?? null,
    slug: updated.slug ?? null,
    query: updated.query ?? null,
    weights: updated.weights ?? null,
    workspaceId: updated.workspaceId ?? null,
    sourceDevice: updated.sourceDevice,
    claimedAt,
    claimedDevice,
  };
}
