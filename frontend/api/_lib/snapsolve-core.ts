import { createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { createDbClient } from "../../src/db/index.js";
import { snapSolveOutbox } from "../../src/db/schema.js";
import { serverEnv } from "./env.js";
import { logger } from "./log.js";

const PRODUCT_SLUG = "sideby";
const CORE_V2_REQUEST_TAG = "snapsolve-core-request-v2";
const CORE_V2_HKDF_SALT = "snapsolve-core-hkdf-v2";
const CORE_V2_REQUEST_KEY_INFO = "snapsolve-core/v2/request";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SnapSolveEventType = "sideby.comparison.completed" | "sideby.decision.saved";
type SnapSolveOutboxRow = typeof snapSolveOutbox.$inferSelect;

export type SnapSolveCoreV2WorkspaceResolution = {
  snapsolve_user_id: string;
  default_workspace_id: string | null;
  workspaces: Array<{
    workspace_id: string;
    name: string;
    slug: string;
    role: "owner" | "admin" | "member";
    plan: string;
    product_enabled: boolean;
  }>;
};

export type SnapSolveWorkspaceSession =
  | SnapSolveCoreV2WorkspaceResolution
  | {
      snapsolve_user_id: string;
      product: string;
      workspace: {
        id: string;
        name: string;
        slug: string | null;
        plan: string | null;
      } | null;
      products: Array<{
        slug: string;
        name: string;
        tagline: string | null;
        icon_url: string | null;
        launch_url: string | null;
        status: string;
        enabled: boolean;
        entitlement: {
          allowed: boolean;
          reason: string | null;
          plan: string | null;
          source: string | null;
        } | null;
      }>;
      reason: string | null;
    };

export type SnapSolveEntitlement = {
  allowed: boolean;
  snapsolve_user_id: string | null;
  workspace_id: string | null;
  product: string;
  feature: string;
  source: string | null;
  plan: string | null;
  reason?: string | null;
  expires_at?: string | null;
  subscription_status?: string | null;
  cancel_at_period_end?: boolean;
  current_period_end?: string | null;
  trial_ends_at?: string | null;
  grace_ends_at?: string | null;
};

export type SnapSolveLifecycleSummary = {
  workspace_id: string;
  workspace_name: string;
  plan: "flow" | "pulse" | "core" | "orbit";
  status: string;
  current_period_start: string | null;
  current_period_end: string | null;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  cancel_at_period_end: boolean;
  role: "owner" | "admin" | "member";
  can_manage_billing: boolean;
  can_cancel_directly: boolean;
  can_downgrade_to_pulse: boolean;
  already_submitted_exit_feedback: boolean;
  ecosystem_products: Array<{
    slug: string;
    name: string;
    product_enabled: boolean;
    allowed: boolean;
    state: string;
    reason: string | null;
  }>;
};

export type SnapSolveCancelSubscriptionResponse = {
  mode: "direct" | "portal_fallback";
  cancelled?: boolean;
  already_canceling?: boolean;
  cancel_at_period_end?: boolean;
  current_period_end?: string | null;
  trial_ends_at?: string | null;
  portal_url?: string;
};

export type SnapSolveExitFeedbackResponse = {
  success: boolean;
  duplicate: boolean;
  feedback_id: string | null;
};

export type SnapSolvePortalResponse = {
  portal_url: string;
};

export class SnapSolveCoreHttpError extends Error {
  status: number;
  endpoint: string;

  constructor(endpoint: string, status: number, message: string) {
    super(message);
    this.name = "SnapSolveCoreHttpError";
    this.status = status;
    this.endpoint = endpoint;
  }
}

export type SnapSolveProductWorkspace = {
  status: "linked" | "pending_cockpit_identity" | "disabled";
  workspace_id: string | null;
  workspace_slug?: string | null;
  snapsolve_user_id: string;
  product: string;
  external_workspace_id: string;
  ecosystem_products?: string[];
  created: boolean;
  linked: boolean;
  reason?: string | null;
};

function getConfig() {
  const coreUrl = serverEnv.snapsolveCoreUrl?.replace(/\/+$/, "");
  const secret = serverEnv.snapsolveSidebySecret;
  if (!coreUrl || !secret) return null;
  // The signing secret must never travel over cleartext HTTP in production.
  if (!coreUrl.startsWith("https://") && (process.env.VERCEL === "1" || process.env.NODE_ENV === "production")) {
    logger.error("SNAPSOLVE_CORE_URL must use https in production; bridge disabled.");
    return null;
  }
  return { coreUrl, secret };
}

function signPayload(secret: string, timestamp: string, body: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

function signPayloadV2(args: {
  secret: string;
  method: string;
  route: string;
  timestamp: string;
  nonce: string;
  body: string;
}) {
  const bodyHash = createHash("sha256").update(args.body, "utf8").digest("hex");
  const signingString = [
    CORE_V2_REQUEST_TAG,
    args.method.toUpperCase(),
    args.route.replace(/^\/+/, "").replace(/\/+$/, ""),
    PRODUCT_SLUG,
    args.timestamp,
    args.nonce,
    bodyHash,
  ].join("\n");
  const requestKey = Buffer.from(
    hkdfSync("sha256", Buffer.from(args.secret, "utf8"), Buffer.from(CORE_V2_HKDF_SALT, "utf8"), Buffer.from(CORE_V2_REQUEST_KEY_INFO, "utf8"), 32),
  );
  return createHmac("sha256", requestKey).update(signingString).digest("hex");
}

function safeMetadata(metadata: Record<string, unknown>) {
  const safe: Record<string, unknown> = {};
  for (const key of ["comparison_id", "decision_id", "project_id", "workspace_id", "status", "category", "source"]) {
    const value = metadata[key];
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      safe[key] = value;
    }
  }
  return safe;
}

async function postEvent(row: SnapSolveOutboxRow) {
  const config = getConfig();
  if (!config) return false;

  const body = JSON.stringify({
    clerk_user_id: row.clerkUserId,
    email: row.email,
    event_id: row.eventId,
    event_type: row.eventType,
    event_version: 1,
    metadata: row.metadata ?? {},
    occurred_at: row.createdAt.toISOString(),
    product: PRODUCT_SLUG,
    product_user_id: row.productUserId,
    trace_id: row.id,
    workspace_id: row.workspaceId,
  });
  const timestamp = new Date().toISOString();
  const response = await fetch(`${config.coreUrl}/api/core/v1/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-snapsolve-product": PRODUCT_SLUG,
      "x-snapsolve-signature": `sha256=${signPayload(config.secret, timestamp, body)}`,
      "x-snapsolve-timestamp": timestamp,
    },
    body,
    signal: AbortSignal.timeout(3_000),
  });

  if (!response.ok) {
    throw new Error(`SnapSolve Core event ingestion failed with ${response.status}: ${await response.text()}`);
  }

  return true;
}

async function postSignedJson<T>(endpoint: string, payload: Record<string, unknown>): Promise<T | null> {
  const config = getConfig();
  if (!config) return null;

  const body = JSON.stringify({ ...payload, product: PRODUCT_SLUG });
  const timestamp = new Date().toISOString();
  const response = await fetch(`${config.coreUrl}${endpoint}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-snapsolve-product": PRODUCT_SLUG,
      "x-snapsolve-signature": `sha256=${signPayload(config.secret, timestamp, body)}`,
      "x-snapsolve-timestamp": timestamp,
    },
    body,
    signal: AbortSignal.timeout(3_000),
  });

  if (!response.ok) {
    const rawText = await response.text();
    let parsedMessage = `SnapSolve Core ${endpoint} failed with ${response.status}`;
    try {
      const parsed = JSON.parse(rawText) as { error?: unknown };
      if (typeof parsed.error === "string" && parsed.error.trim()) {
        parsedMessage = parsed.error.trim();
      }
    } catch {
      // Keep sanitized fallback message.
    }
    throw new SnapSolveCoreHttpError(endpoint, response.status, parsedMessage);
  }

  return (await response.json()) as T;
}

async function postSignedJsonV2<T>(route: string, payload: Record<string, unknown>): Promise<T | null> {
  const config = getConfig();
  if (!config) return null;

  const normalizedRoute = route.replace(/^\/+/, "").replace(/\/+$/, "");
  const body = JSON.stringify({ ...payload, product: PRODUCT_SLUG });
  const timestamp = new Date().toISOString();
  const nonce = randomBytes(24).toString("base64url");
  const signature = signPayloadV2({
    secret: config.secret,
    method: "POST",
    route: normalizedRoute,
    timestamp,
    nonce,
    body,
  });

  const endpoint = `/api/core/v2/${normalizedRoute}`;
  const response = await fetch(`${config.coreUrl}${endpoint}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-snapsolve-product": PRODUCT_SLUG,
      "x-snapsolve-timestamp": timestamp,
      "x-snapsolve-nonce": nonce,
      "x-snapsolve-signature-version": "2",
      "x-snapsolve-signature": `sha256=${signature}`,
    },
    body,
    signal: AbortSignal.timeout(3_000),
  });

  if (!response.ok) {
    const rawText = await response.text();
    let parsedMessage = `SnapSolve Core ${endpoint} failed with ${response.status}`;
    try {
      const parsed = JSON.parse(rawText) as { error?: unknown };
      if (typeof parsed.error === "string" && parsed.error.trim()) {
        parsedMessage = parsed.error.trim();
      }
    } catch {
      // Keep sanitized fallback message.
    }
    throw new SnapSolveCoreHttpError(endpoint, response.status, parsedMessage);
  }

  return (await response.json()) as T;
}

export async function resolveSnapSolveWorkspaceSession(args: {
  clerkUserId: string;
  email?: string | null;
  emailVerified?: boolean;
  autoLinkPersonal?: boolean;
}): Promise<SnapSolveWorkspaceSession | null> {
  const emailVerified = Boolean(args.email) && args.emailVerified === true;
  try {
    const resolved = await postSignedJsonV2<SnapSolveWorkspaceSession>("workspaces/resolve", {
      clerk_user_id: args.clerkUserId,
      email: args.email ?? null,
      // A synchronized database email is not evidence of verification.
      email_verified: emailVerified,
      product_user_id: args.clerkUserId,
    });

    if (
      args.autoLinkPersonal
      && resolved
      && "workspaces" in resolved
      && Array.isArray(resolved.workspaces)
      && resolved.workspaces.length > 0
      && resolved.default_workspace_id
    ) {
      return resolved;
    }

    if (!args.autoLinkPersonal) {
      return resolved;
    }
  } catch (error) {
    if (!args.autoLinkPersonal) {
      logger.warn("SnapSolve workspace session unavailable", {
        error: error instanceof Error ? error.message : String(error),
        userId: args.clerkUserId,
      });
      return null;
    }
  }

  // Personal SideBy user has no linked workspace yet (or v2 returned 403 prior to product_local binding).
  // Auto-link personal workspace via Core /api/core/v1/workspaces using session-derived clerkUserId + real email_verified.
  const linked = await createOrLinkSnapSolveWorkspace({
    clerkUserId: args.clerkUserId,
    email: args.email ?? null,
    emailVerified,
    externalWorkspaceId: args.clerkUserId,
    externalOwnerId: args.clerkUserId,
    workspaceName: "Personal Workspace",
    metadata: { source: "sideby_personal_autolink" },
  });

  if (!linked || linked.status !== "linked" || !linked.workspace_id) {
    return null;
  }

  try {
    const reResolved = await postSignedJsonV2<SnapSolveCoreV2WorkspaceResolution>("workspaces/resolve", {
      clerk_user_id: args.clerkUserId,
      email: args.email ?? null,
      email_verified: emailVerified,
      product_user_id: args.clerkUserId,
    });
    if (reResolved && Array.isArray(reResolved.workspaces) && reResolved.workspaces.length > 0) {
      return reResolved;
    }
  } catch {
    // Fall back to the freshly linked workspace summary below if v2 flag is disabled.
  }

  return {
    snapsolve_user_id: linked.snapsolve_user_id,
    default_workspace_id: linked.workspace_id,
    workspaces: [
      {
        workspace_id: linked.workspace_id,
        name: "Personal Workspace",
        slug: linked.workspace_slug ?? "personal",
        role: "owner",
        plan: "flow",
        product_enabled: linked.ecosystem_products?.includes("sideby") ?? true,
      },
    ],
  };
}

export async function checkSnapSolveEntitlement(args: {
  clerkUserId: string;
  email?: string | null;
  emailVerified?: boolean;
  feature?: string | null;
  workspaceId?: string | null;
}): Promise<SnapSolveEntitlement | null> {
  const payload = {
    clerk_user_id: args.clerkUserId,
    email: args.email ?? null,
    // A synchronized database email is not evidence of verification.
    email_verified: Boolean(args.email) && args.emailVerified === true,
    feature: args.feature ?? "*",
    product_user_id: args.clerkUserId,
    workspace_id: args.workspaceId ?? null,
  };

  try {
    if (args.workspaceId && UUID_PATTERN.test(args.workspaceId)) {
      try {
        return await postSignedJsonV2<SnapSolveEntitlement>("entitlements/check", payload);
      } catch (error) {
        if (error instanceof SnapSolveCoreHttpError && error.status === 404) {
          return await postSignedJson<SnapSolveEntitlement>("/api/core/v1/entitlements/check", payload);
        }
        throw error;
      }
    }
    return await postSignedJson<SnapSolveEntitlement>("/api/core/v1/entitlements/check", payload);
  } catch (error) {
    logger.warn("SnapSolve entitlement check unavailable", {
      error: error instanceof Error ? error.message : String(error),
      userId: args.clerkUserId,
    });
    return null;
  }
}

export async function createOrLinkSnapSolveWorkspace(args: {
  clerkUserId: string;
  email?: string | null;
  emailVerified?: boolean;
  externalWorkspaceId: string;
  workspaceName: string;
  externalOwnerId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<SnapSolveProductWorkspace | null> {
  try {
    return await postSignedJson<SnapSolveProductWorkspace>("/api/core/v1/workspaces", {
      clerk_user_id: args.clerkUserId,
      email: args.email ?? null,
      // A synchronized database email is not evidence of verification.
      email_verified: Boolean(args.email) && args.emailVerified === true,
      external_owner_id: args.externalOwnerId ?? args.clerkUserId,
      external_workspace_id: args.externalWorkspaceId,
      metadata: {
        source: "sideby_workspace_create",
        ...(args.metadata ?? {}),
      },
      product_user_id: args.clerkUserId,
      workspace_name: args.workspaceName,
    });
  } catch (error) {
    logger.warn("SnapSolve workspace link unavailable", {
      error: error instanceof Error ? error.message : String(error),
      userId: args.clerkUserId,
      workspaceId: args.externalWorkspaceId,
    });
    return null;
  }
}

export async function queueSnapSolveEvent(args: {
  eventType: SnapSolveEventType;
  idempotencyKey: string;
  clerkUserId: string | null;
  workspaceId?: string | null;
  email?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const db = createDbClient();
  const productUserId = args.clerkUserId ?? "anonymous";
  const metadata = {
    ...safeMetadata(args.metadata ?? {}),
    source: "sideby",
  };

  await db
    .insert(snapSolveOutbox)
    .values({
      clerkUserId: args.clerkUserId,
      email: args.email ?? null,
      eventId: `${args.eventType}:${args.idempotencyKey}`,
      eventType: args.eventType,
      metadata,
      product: PRODUCT_SLUG,
      productUserId,
      status: "queued",
      workspaceId: args.workspaceId ?? null,
    })
    .onConflictDoNothing({ target: snapSolveOutbox.eventId });
}

export async function flushSnapSolveOutbox(limit = 25) {
  const db = createDbClient();
  const rows = await db
    .select()
    .from(snapSolveOutbox)
    .where(and(eq(snapSolveOutbox.status, "queued"), lte(snapSolveOutbox.nextAttemptAt, new Date())))
    .orderBy(asc(snapSolveOutbox.createdAt))
    .limit(limit);

  let delivered = 0;
  for (const row of rows) {
    try {
      const sent = await postEvent(row);
      if (!sent) break;
      await db
        .update(snapSolveOutbox)
        .set({
          deliveredAt: new Date(),
          lastError: null,
          status: "delivered",
          updatedAt: new Date(),
        })
        .where(eq(snapSolveOutbox.id, row.id));
      delivered += 1;
    } catch (error) {
      const attempts = row.attemptCount + 1;
      logger.warn("SnapSolve outbox delivery failed", {
        attempts,
        eventId: row.eventId,
        error: error instanceof Error ? error.message : String(error),
      });
      await db
        .update(snapSolveOutbox)
        .set({
          attemptCount: attempts,
          lastError: error instanceof Error ? error.message.slice(0, 500) : "Unknown SnapSolve Core error",
          nextAttemptAt: sql`now() + (${Math.min(900, 30 * attempts)} || ' seconds')::interval`,
          status: attempts >= 10 ? "failed" : "queued",
          updatedAt: new Date(),
        })
        .where(eq(snapSolveOutbox.id, row.id));
    }
  }

  return { delivered, scanned: rows.length };
}

export async function getSnapSolveLifecycleState(args: {
  clerkUserId: string;
  workspaceId: string;
}): Promise<SnapSolveLifecycleSummary | null> {
  return postSignedJson<SnapSolveLifecycleSummary>("/api/core/v1/subscription-lifecycle/state", {
    clerk_user_id: args.clerkUserId,
    product_user_id: args.clerkUserId,
    workspace_id: args.workspaceId,
    sourceProduct: PRODUCT_SLUG,
  });
}

export async function submitSnapSolveExitFeedback(args: {
  clerkUserId: string;
  workspaceId: string;
  reasonCode: string;
  comment?: string | null;
}): Promise<SnapSolveExitFeedbackResponse | null> {
  return postSignedJson<SnapSolveExitFeedbackResponse>("/api/core/v1/subscription-lifecycle/exit-feedback", {
    clerk_user_id: args.clerkUserId,
    product_user_id: args.clerkUserId,
    workspace_id: args.workspaceId,
    sourceProduct: PRODUCT_SLUG,
    reasonCode: args.reasonCode,
    comment: args.comment ?? null,
  });
}

export async function cancelSnapSolveSubscription(args: {
  clerkUserId: string;
  workspaceId: string;
}): Promise<SnapSolveCancelSubscriptionResponse | null> {
  return postSignedJson<SnapSolveCancelSubscriptionResponse>("/api/core/v1/subscription-lifecycle/cancel", {
    clerk_user_id: args.clerkUserId,
    product_user_id: args.clerkUserId,
    workspace_id: args.workspaceId,
    sourceProduct: PRODUCT_SLUG,
  });
}

export async function createSnapSolveLifecyclePortal(args: {
  clerkUserId: string;
  workspaceId: string;
}): Promise<SnapSolvePortalResponse | null> {
  return postSignedJson<SnapSolvePortalResponse>("/api/core/v1/subscription-lifecycle/portal", {
    clerk_user_id: args.clerkUserId,
    product_user_id: args.clerkUserId,
    workspace_id: args.workspaceId,
    sourceProduct: PRODUCT_SLUG,
  });
}
