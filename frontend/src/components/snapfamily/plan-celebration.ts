import { isSnapFamilyPlan, type SnapFamilyPlan } from "./snapfamily-copy";

const KEY_PREFIX = "snapfamily:plan-seen:v1:";

type SeenPlan = { plan: string; known: string[] };

const readSeen = (key: string): SeenPlan | null => {
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SeenPlan> | null;
    if (typeof parsed?.plan !== "string" || !Array.isArray(parsed.known)) return null;
    return { plan: parsed.plan, known: parsed.known.filter((item) => typeof item === "string") };
  } catch {
    return null;
  }
};

/**
 * Records the plan the server just reported and says whether to celebrate it.
 * Call it only with a plan confirmed by the server, never a default or cached one.
 *
 * True once per user and plan on this device: when the plan moved up from Flow
 * since the last visit, or when the user has just come back from checkout.
 * A subscriber seen for the first time without a checkout is only recorded, so
 * a brief billing outage that reports Flow does not greet them again later.
 */
export function claimPlanCelebration(
  userId: string,
  planKey: string,
  returnedFromCheckout = false,
): planKey is SnapFamilyPlan {
  const paid = isSnapFamilyPlan(planKey);
  try {
    const key = `${KEY_PREFIX}${userId}`;
    const seen = readSeen(key);
    const known = seen?.known ?? [];
    const isNew = paid && !known.includes(planKey);
    window.localStorage.setItem(key, JSON.stringify({ plan: planKey, known: isNew ? [...known, planKey] : known }));
    return isNew && (returnedFromCheckout || seen?.plan === "flow");
  } catch {
    // Storage is blocked, so "once" cannot be remembered: celebrate only a real checkout return.
    return paid && returnedFromCheckout;
  }
}
