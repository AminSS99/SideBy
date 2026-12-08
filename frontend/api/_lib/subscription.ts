import { eq } from "drizzle-orm";
import { createDbClient } from "../../src/db/index.js";
import { users } from "../../src/db/schema.js";
import { lookupClerkEmailVerification } from "./clerk-email.js";
import {
  checkSnapSolveEntitlement,
  resolveSnapSolveWorkspaceSession,
  type SnapSolveCoreV2WorkspaceResolution,
  type SnapSolveEntitlement,
} from "./snapsolve-core.js";
import { logger } from "./log.js";
import { dailyLimitsFor } from "./plan-limits.js";

export type BillingPlan = "free" | "pro" | "team" | "business";
export type SubscriptionSource =
  | "snapsolve_entitlement"
  | "snapsolve_workspace"
  | "local_org"
  | "local_subscription"
  | "comped_override"
  | "free_fallback";

export type SubscriptionFeature =
  | "comparison"
  | "followUp"
  | "refresh"
  | "export"
  | "watchlist"
  | "chat"
  | "knowledgeUpload"
  | "team";

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "paused"
  | "expired"
  | "inactive"
  | "free"
  | "unknown";

export type SubscriptionState = {
  plan: BillingPlan;
  source: SubscriptionSource;
  status: SubscriptionStatus;
  isUnlimited: boolean;
  billingConfigured: boolean;
  billingProvider: "dodo" | "snapsolve" | "none";
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  canManageBilling: boolean;
  ecosystemProducts: unknown[];
  entitlement: {
    allowed: boolean;
    feature: string;
    plan: string | null;
    reason: string | null;
    source: string | null;
    workspaceId: string | null;
  } | null;
  snapsolveWorkspace: {
    id: string;
    name: string;
    slug: string | null;
    plan: string | null;
  } | null;
  limits: SubscriptionLimits;
  message: string;
};

export type SubscriptionLimits = {
  comparisonsPerDay: number;
  followUpsPerDay: number;
  refreshesPerDay: number;
  exportsPerDay: number;
  watchlistsPerDay: number;
};

export function getFreeLimits(): SubscriptionLimits {
  return getPlanLimits("free");
}

export function getPlanLimits(plan: BillingPlan): SubscriptionLimits {
  const daily = dailyLimitsFor(plan);
  return {
    comparisonsPerDay: daily.comparison,
    followUpsPerDay: daily.followUp,
    refreshesPerDay: daily.refresh,
    exportsPerDay: daily.export,
    watchlistsPerDay: daily.watchlist,
  };
}

export function normalizePlan(productId?: string | null): BillingPlan {
  if (!productId) return "free";
  if (productId === process.env.DODO_PRO_PRODUCT_ID) return "pro";
  if (productId === process.env.DODO_TEAM_PRODUCT_ID) return "team";
  if (productId === process.env.DODO_ENTERPRISE_PRODUCT_ID) return "business";
  return "free";
}

export function isBillingConfigured() {
  const snapsolveReady = Boolean(process.env.SNAPSOLVE_CORE_URL && process.env.SNAPSOLVE_SIDEBY_SECRET);
  return {
    billingConfigured: snapsolveReady,
    billingProvider: snapsolveReady ? "snapsolve" as const : "none" as const,
  };
}

export function mapSnapSolvePlan(plan: string | null | undefined): BillingPlan {
  switch ((typeof plan === "string" ? plan : "").toLowerCase()) {
    case "pulse":
    case "pro":
      return "pro";
    case "core":
    case "team":
      return "team";
    case "orbit":
    case "enterprise":
    case "business":
      return "business";
    default:
      return "free";
  }
}

const KNOWN_STATUSES = new Set<SubscriptionStatus>([
  "active",
  "trialing",
  "past_due",
  "canceled",
  "paused",
  "expired",
  "inactive",
  "free",
  "unknown",
]);

function normalizeEntitlementStatus(rawStatus: string | null | undefined, authorized: boolean): SubscriptionStatus {
  const normalized = (rawStatus ?? "").trim().toLowerCase();
  if (normalized === "cancelled") return "canceled";
  if (KNOWN_STATUSES.has(normalized as SubscriptionStatus)) {
    return normalized as SubscriptionStatus;
  }
  return authorized ? "active" : "inactive";
}

function buildState(args: {
  plan: BillingPlan;
  source: SubscriptionSource;
  status?: SubscriptionState["status"];
  trialEndsAt?: string | null;
  currentPeriodEnd?: string | null;
  graceEndsAt?: string | null;
  cancelAtPeriodEnd?: boolean;
  canManageBilling?: boolean;
  ecosystemProducts?: unknown[];
  entitlement?: SubscriptionState["entitlement"];
  snapsolveWorkspace?: SubscriptionState["snapsolveWorkspace"];
}): SubscriptionState {
  const billing = isBillingConfigured();
  const limits = getPlanLimits(args.plan);
  const isPaid = args.plan !== "free";

  return {
    plan: args.plan,
    source: args.source,
    status: args.status ?? (isPaid ? "active" : "unknown"),
    isUnlimited: false,
    ...billing,
    trialEndsAt: args.trialEndsAt ?? null,
    currentPeriodEnd: args.currentPeriodEnd ?? null,
    graceEndsAt: args.graceEndsAt ?? null,
    cancelAtPeriodEnd: args.cancelAtPeriodEnd ?? false,
    canManageBilling: args.canManageBilling ?? true,
    ecosystemProducts: args.ecosystemProducts ?? [],
    entitlement: args.entitlement ?? null,
    snapsolveWorkspace: args.snapsolveWorkspace ?? null,
    limits,
    message: isPaid
      ? "Your SnapSolve plan limits are active."
      : "You are on the free SideBy plan.",
  };
}

async function getUserIdentity(userId: string): Promise<{ email: string | null; emailVerified: boolean }> {
  let dbEmail: string | null = null;
  try {
    const db = createDbClient();
    const [row] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    dbEmail = row?.email ?? null;
  } catch (error) {
    logger.warn("Unable to load user email for subscription resolution", {
      error: error instanceof Error ? error.message : String(error),
      userId,
    });
  }

  const clerkClaim = await lookupClerkEmailVerification(userId, dbEmail);
  return {
    email: dbEmail ?? clerkClaim.email,
    emailVerified: clerkClaim.emailVerified,
  };
}

function isCoreV2WorkspaceResolution(value: unknown): value is SnapSolveCoreV2WorkspaceResolution {
  return Boolean(
    value
    && typeof value === "object"
    && "workspaces" in value
    && Array.isArray((value as { workspaces?: unknown }).workspaces),
  );
}

function stateFromEntitlement(args: {
  entitlement: SnapSolveEntitlement;
  feature: SubscriptionFeature;
  source: SubscriptionSource;
  snapsolveWorkspace?: SubscriptionState["snapsolveWorkspace"];
  canManageBilling?: boolean;
}): SubscriptionState {
  const { entitlement } = args;
  const authorized = entitlement.allowed === true
    && entitlement.product === "sideby"
    && (entitlement.feature === args.feature || entitlement.feature === "*");
  const plan = authorized ? mapSnapSolvePlan(entitlement.plan) : "free";
  return buildState({
    plan,
    source: args.source,
    status: normalizeEntitlementStatus(entitlement.subscription_status, authorized),
    trialEndsAt: entitlement.trial_ends_at ?? null,
    currentPeriodEnd: entitlement.current_period_end ?? entitlement.expires_at ?? null,
    graceEndsAt: entitlement.grace_ends_at ?? null,
    cancelAtPeriodEnd: entitlement.cancel_at_period_end === true,
    canManageBilling: args.canManageBilling ?? true,
    entitlement: {
      allowed: authorized,
      feature: entitlement.feature,
      plan: entitlement.plan,
      reason: entitlement.reason ?? null,
      source: entitlement.source,
      workspaceId: entitlement.workspace_id,
    },
    snapsolveWorkspace: args.snapsolveWorkspace ?? null,
  });
}

async function resolveSnapSolveState(args: {
  userId: string;
  email: string | null;
  emailVerified: boolean;
  feature: SubscriptionFeature;
}): Promise<SubscriptionState | null> {
  const entitlement = await checkSnapSolveEntitlement({
    clerkUserId: args.userId,
    email: args.email,
    emailVerified: args.emailVerified,
    feature: args.feature,
  });

  const needsWorkspaceResolution = Boolean(
    entitlement
    && entitlement.allowed !== true
    && entitlement.workspace_id === null
    && (entitlement.reason === "workspace_required" || entitlement.reason === "workspace_membership_required"),
  );

  if (entitlement && !needsWorkspaceResolution) {
    return stateFromEntitlement({
      entitlement,
      feature: args.feature,
      source: "snapsolve_entitlement",
    });
  }

  const session = await resolveSnapSolveWorkspaceSession({
    clerkUserId: args.userId,
    email: args.email,
    emailVerified: args.emailVerified,
    autoLinkPersonal: true,
  });

  if (isCoreV2WorkspaceResolution(session)) {
    const selected =
      session.workspaces.find((ws) => ws.workspace_id === session.default_workspace_id)
      ?? session.workspaces.find((ws) => ws.role === "owner")
      ?? session.workspaces[0];

    if (!selected || selected.product_enabled !== true) {
      return null;
    }

    const canManageBilling = selected.role === "owner" || selected.role === "admin";
    const workspaceSummary = {
      id: selected.workspace_id,
      name: selected.name,
      slug: selected.slug,
      plan: selected.plan,
    };

    const workspaceEntitlement = await checkSnapSolveEntitlement({
      clerkUserId: args.userId,
      email: args.email,
      emailVerified: args.emailVerified,
      workspaceId: selected.workspace_id,
      feature: args.feature,
    });

    if (workspaceEntitlement) {
      return stateFromEntitlement({
        entitlement: workspaceEntitlement,
        feature: args.feature,
        source: "snapsolve_workspace",
        snapsolveWorkspace: workspaceSummary,
        canManageBilling,
      });
    }
    return null;
  }

  const workspace = session?.workspace ?? null;
  const sidebyProduct = Array.isArray(session?.products) ? session.products.find((product) => product.slug === "sideby") : undefined;
  // Workspace billing alone never grants access to an individual product.
  // SideBy must be explicitly enabled and its entitlement must allow access.
  if (session?.product !== "sideby" || sidebyProduct?.enabled !== true || sidebyProduct.entitlement?.allowed !== true) return null;

  const rawPlan = sidebyProduct.entitlement.plan;
  return buildState({
    plan: mapSnapSolvePlan(rawPlan),
    source: "snapsolve_workspace",
    status: "active",
    entitlement: sidebyProduct?.entitlement
      ? {
          allowed: sidebyProduct.entitlement.allowed,
          feature: "*",
          plan: sidebyProduct.entitlement.plan,
          reason: sidebyProduct.entitlement.reason,
          source: sidebyProduct.entitlement.source,
          workspaceId: workspace?.id ?? null,
        }
      : null,
    snapsolveWorkspace: workspace,
  });
}

/**
 * Operator-granted top tier for specific accounts (e.g. the owner's tester
 * account). The allow-list lives only in the server environment variable
 * SIDEBY_COMPED_BUSINESS_USER_IDS (comma-separated Clerk user ids, never in
 * the repository) and matches the verified Clerk `sub` exactly: no emails, no
 * patterns, no client-supplied values. Malformed entries are ignored.
 */
const CLERK_USER_ID_PATTERN = /^user_[A-Za-z0-9]{20,40}$/;
const MAX_COMPED_USERS = 5;

export function isCompedBusinessUser(userId: string | null | undefined): boolean {
  if (!userId || !CLERK_USER_ID_PATTERN.test(userId)) return false;
  const raw = process.env.SIDEBY_COMPED_BUSINESS_USER_IDS;
  if (!raw) return false;
  const allowed = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => CLERK_USER_ID_PATTERN.test(entry))
    .slice(0, MAX_COMPED_USERS);
  return allowed.includes(userId);
}

export async function resolveSubscriptionState(args: {
  userId: string | null;
  orgId?: string | null;
  feature?: SubscriptionFeature;
}): Promise<SubscriptionState> {
  if (!args.userId) {
    return buildState({ plan: "free", source: "free_fallback", status: "unknown" });
  }

  if (isCompedBusinessUser(args.userId)) {
    return buildState({ plan: "business", source: "comped_override", status: "active" });
  }

  // Central entitlements are the sole billing authority. A missing bridge is
  // a configuration failure, never permission to resurrect legacy payments.
  if (!isBillingConfigured().billingConfigured) {
    return buildState({ plan: "free", source: "free_fallback", status: "unknown" });
  }

  const identity = await getUserIdentity(args.userId);
  const snapsolveState = await resolveSnapSolveState({
    userId: args.userId,
    email: identity.email,
    emailVerified: identity.emailVerified,
    feature: args.feature ?? "comparison",
  });
  if (snapsolveState) return snapsolveState;

  return buildState({ plan: "free", source: "free_fallback", status: "unknown" });
}
