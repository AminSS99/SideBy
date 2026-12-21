/**
 * Single canonical source of truth for SnapSolve Core billing tiers,
 * checkout/portal origin, plan limits, feature gates, and structured
 * PLAN_LIMIT_REACHED error payloads. Product IDs live in server env vars only.
 *
 * Pure TypeScript with zero runtime imports so it can be shared safely by both
 * Vite frontend code (`src/`) and Vercel Functions (`api/`).
 */

export type CanonicalPlan = "flow" | "pulse" | "core" | "orbit";
export type PaidCanonicalPlan = Exclude<CanonicalPlan, "flow">;
export type LegacyDbPlan = "free" | "pro" | "team" | "business";

/**
 * Apex SnapSolve origin. Using `https://www.snapsolve.ink/cockpit/` triggers a
 * 308 redirect on `/cockpit/assets/*` to apex `https://snapsolve.ink`, which
 * violates SnapSolve's `script-src 'self'` CSP and blanks the checkout page.
 */
export const SNAPSOLVE_CANONICAL_ORIGIN = "https://snapsolve.ink";
export const SNAPSOLVE_BILLING_BASE_URL = `${SNAPSOLVE_CANONICAL_ORIGIN}/cockpit/#/subscription`;
export const SNAPSOLVE_REFUND_POLICY_URL = `${SNAPSOLVE_CANONICAL_ORIGIN}/refund`;
const ALLOWED_SNAPSOLVE_HOSTNAMES = new Set(["snapsolve.ink", "www.snapsolve.ink"]);

function parseSafeSnapSolveUrl(rawBase: string | null | undefined, fallbackUrl: string): URL {
  const candidate = rawBase?.trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (
        parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password &&
        ALLOWED_SNAPSOLVE_HOSTNAMES.has(parsed.hostname.toLowerCase())
      ) {
        return parsed;
      }
    } catch {
      // Fall back to trusted apex URL below.
    }
  }
  return new URL(fallbackUrl);
}

function appendParamsToSnapSolveUrl(url: URL, params: URLSearchParams): string {
  const hash = url.hash || "";
  if (hash.startsWith("#/") && !hash.includes("?") && !url.search) {
    return `${url.origin}${url.pathname}${hash}?${params.toString()}`;
  }
  params.forEach((value, key) => {
    url.searchParams.set(key, value);
  });
  return url.toString();
}

export function buildSnapSolveBillingUrl(
  plan?: PaidCanonicalPlan,
  options?: { baseUrl?: string | null; workspaceId?: string | null },
): string {
  const safeUrl = parseSafeSnapSolveUrl(options?.baseUrl, SNAPSOLVE_BILLING_BASE_URL);
  const params = new URLSearchParams({ from: "sideby" });
  if (plan) params.set("plan", plan);
  if (options?.workspaceId) params.set("workspace", options.workspaceId);
  return appendParamsToSnapSolveUrl(safeUrl, params);
}

export function buildSnapSolveCancelUrl(options?: {
  baseUrl?: string | null;
  workspaceId?: string | null;
}): string {
  const safeUrl = parseSafeSnapSolveUrl(options?.baseUrl, SNAPSOLVE_BILLING_BASE_URL);
  const params = new URLSearchParams({ from: "sideby", action: "cancel" });
  if (options?.workspaceId) params.set("workspace", options.workspaceId);
  return appendParamsToSnapSolveUrl(safeUrl, params);
}

export function formatPlanPrice(price: number): string {
  if (!Number.isFinite(price)) return "0";
  return Number.isInteger(price) ? String(price) : price.toFixed(2);
}

export function toDbPlan(plan: CanonicalPlan): LegacyDbPlan {
  switch (plan) {
    case "pulse":
      return "pro";
    case "core":
      return "team";
    case "orbit":
      return "business";
    case "flow":
    default:
      return "free";
  }
}

export function fromDbPlan(plan: string | null | undefined): CanonicalPlan {
  switch ((plan ?? "").trim().toLowerCase()) {
    case "pulse":
    case "pro":
      return "pulse";
    case "core":
    case "team":
      return "core";
    case "orbit":
    case "business":
    case "enterprise":
      return "orbit";
    case "flow":
    case "free":
    default:
      return "flow";
  }
}

/**
 * Resolves a Dodo product ID strictly from server environment configuration.
 * Returns `null` when env vars are unset or the ID is unknown so callers fail
 * closed instead of falling back to hardcoded IDs or untrusted metadata.
 */
export function resolveCanonicalPlanByProductId(
  productId: string | null | undefined,
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): PaidCanonicalPlan | null {
  const normalized = productId?.trim();
  if (!normalized || normalized === "unknown") return null;

  const pulseEnv = env.DODO_PULSE_PRODUCT_ID?.trim();
  if (pulseEnv && normalized === pulseEnv) return "pulse";

  const coreEnv = env.DODO_CORE_PRODUCT_ID?.trim();
  if (coreEnv && normalized === coreEnv) return "core";

  const orbitEnv = env.DODO_ORBIT_PRODUCT_ID?.trim();
  if (orbitEnv && normalized === orbitEnv) return "orbit";

  return null;
}

export type PlanFeatureGate =
  | "comparison"
  | "followUp"
  | "export"
  | "weightedSliders"
  | "citations";

export interface PlanEntitlementMatrix {
  id: CanonicalPlan;
  dbPlan: LegacyDbPlan;
  name: string;
  priceMonthly: number;
  priceLabel: string;
  trialDays: number;
  badge?: string;
  tagline: string;
  recommended?: boolean;
  comparisonsPerMonth: number | null;
  comparisonsPerDay: number;
  followUpsPerMonth: number | null;
  followUpsPerDay: number;
  exportsPerDay: number;
  maxVisibleCitations: number | null; // null = all citations visible
  weightedSliders: boolean;
  exportsEnabled: boolean;
  priorityPipeline: boolean;
  teamFeatures: boolean;
  apiAccess: boolean;
  highlights: readonly string[];
}

export const PLAN_ENTITLEMENTS: Record<CanonicalPlan, PlanEntitlementMatrix> = {
  flow: {
    id: "flow",
    dbPlan: "free",
    name: "Flow",
    priceMonthly: 0,
    priceLabel: "$0",
    trialDays: 0,
    tagline: "Try SideBy with 1 researched comparison per month.",
    comparisonsPerMonth: 1,
    comparisonsPerDay: 1,
    followUpsPerMonth: 1,
    followUpsPerDay: 1,
    exportsPerDay: 0,
    maxVisibleCitations: 2,
    weightedSliders: false,
    exportsEnabled: false,
    priorityPipeline: false,
    teamFeatures: false,
    apiAccess: false,
    highlights: [
      "1 new comparison per month",
      "First 2 source citations visible",
      "1 follow-up preview turn",
      "Public /explore reports stay open",
    ],
  },
  pulse: {
    id: "pulse",
    dbPlan: "pro",
    name: "Pulse",
    priceMonthly: 9,
    priceLabel: "$9",
    trialDays: 3,
    badge: "3-day free trial",
    recommended: true,
    tagline: "Full source-backed comparisons across the SnapSolve ecosystem.",
    comparisonsPerMonth: 100,
    comparisonsPerDay: 10,
    followUpsPerMonth: null,
    followUpsPerDay: 30,
    exportsPerDay: 20,
    maxVisibleCitations: null,
    weightedSliders: true,
    exportsEnabled: true,
    priorityPipeline: false,
    teamFeatures: false,
    apiAccess: false,
    highlights: [
      "10 cited comparisons per day",
      "All primary source citations & URLs",
      "Live weighted criterion sliders",
      "30 follow-up Q&As per day",
      "Markdown, JSON & CSV exports",
    ],
  },
  core: {
    id: "core",
    dbPlan: "team",
    name: "Core",
    priceMonthly: 19,
    priceLabel: "$19",
    trialDays: 0,
    badge: "Teams",
    tagline: "Higher daily limits, priority pipeline, and shared team workflows.",
    comparisonsPerMonth: 300,
    comparisonsPerDay: 25,
    followUpsPerMonth: null,
    followUpsPerDay: 80,
    exportsPerDay: 50,
    maxVisibleCitations: null,
    weightedSliders: true,
    exportsEnabled: true,
    priorityPipeline: true,
    teamFeatures: true,
    apiAccess: false,
    highlights: [
      "25 cited comparisons per day",
      "Priority research pipeline",
      "Shared team decisions & notes",
      "80 follow-up Q&As per day",
      "50 exports per day",
    ],
  },
  orbit: {
    id: "orbit",
    dbPlan: "business",
    name: "Orbit",
    priceMonthly: 39.99,
    priceLabel: "$39.99",
    trialDays: 0,
    badge: "Scale & API",
    tagline: "Maximum throughput, priority execution, and full API access.",
    comparisonsPerMonth: 800,
    comparisonsPerDay: 60,
    followUpsPerMonth: null,
    followUpsPerDay: 200,
    exportsPerDay: 120,
    maxVisibleCitations: null,
    weightedSliders: true,
    exportsEnabled: true,
    priorityPipeline: true,
    teamFeatures: true,
    apiAccess: true,
    highlights: [
      "60 cited comparisons per day",
      "Priority pipeline & fastest queue",
      "API keys & webhook automation",
      "200 follow-up Q&As per day",
      "120 exports per day",
    ],
  },
};

export const PLAN_ORDER: readonly CanonicalPlan[] = ["flow", "pulse", "core", "orbit"];
export const PAID_PLAN_ORDER: readonly PaidCanonicalPlan[] = ["pulse", "core", "orbit"];

export const FLOW_MAX_VISIBLE_CITATIONS = PLAN_ENTITLEMENTS.flow.maxVisibleCitations ?? 2;

export function getPlanEntitlements(plan: CanonicalPlan | LegacyDbPlan | string | null | undefined): PlanEntitlementMatrix {
  return PLAN_ENTITLEMENTS[fromDbPlan(plan)];
}

export function isPaidPlan(plan: CanonicalPlan | LegacyDbPlan | string | null | undefined): boolean {
  return fromDbPlan(plan) !== "flow";
}

export function canUseFeature(
  plan: CanonicalPlan | LegacyDbPlan | string | null | undefined,
  feature: PlanFeatureGate,
): boolean {
  const ent = getPlanEntitlements(plan);
  switch (feature) {
    case "weightedSliders":
      return ent.weightedSliders;
    case "export":
      return ent.exportsEnabled;
    case "citations":
      return ent.maxVisibleCitations === null;
    case "comparison":
    case "followUp":
    default:
      return true;
  }
}

export interface PlanLimitPayload {
  code: "PLAN_LIMIT_REACHED";
  feature: PlanFeatureGate;
  limit: number;
  used: number;
  upgradeUrl: string;
  requiredPlan: PaidCanonicalPlan;
  error: string;
}

export function buildPlanLimitPayload(args: {
  feature: PlanFeatureGate;
  limit: number;
  used: number;
  requiredPlan?: PaidCanonicalPlan;
  error?: string;
}): PlanLimitPayload {
  const requiredPlan = args.requiredPlan ?? "pulse";
  const defaultMessages: Record<PlanFeatureGate, string> = {
    comparison: "Monthly comparison limit reached on Flow (1/1). Upgrade to Pulse for 10 cited comparisons/day.",
    followUp: "You used your 1 free follow-up preview turn. Upgrade to Pulse for 30 follow-ups/day.",
    export: "Markdown, JSON, and CSV exports require Pulse or higher.",
    weightedSliders: "Weighted criterion sliders require Pulse or higher.",
    citations: "Full source citations beyond the first 2 require Pulse or higher.",
  };
  return {
    code: "PLAN_LIMIT_REACHED",
    feature: args.feature,
    limit: args.limit,
    used: args.used,
    upgradeUrl: buildSnapSolveBillingUrl(requiredPlan),
    requiredPlan,
    error: args.error ?? defaultMessages[args.feature],
  };
}
