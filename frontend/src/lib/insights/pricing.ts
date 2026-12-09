/**
 * Cited price extraction, value-for-money and total cost of ownership.
 *
 * Prices come only from fact values that carry an explicit currency amount
 * and sit under a price-like label or category. Nothing is converted between
 * currencies (no exchange rates are fetched or assumed), so two prices in
 * different currencies or billing bases are reported as not comparable.
 */
import {
  ENTITY_KEYS,
  allFacts,
  round,
  toEvidence,
  type Evidence,
  type InsightEntityKey,
  type InsightResult,
} from "./types.js";

export type BillingPeriod = "one_time" | "month" | "year" | "unknown";

export type PricePoint = {
  entity: InsightEntityKey;
  amount: number;
  currency: string;
  period: BillingPeriod;
  perSeat: boolean;
  /** Recurring prices normalized to one month; null for one-time/unknown. */
  monthly: number | null;
  label: string;
  raw: string;
  evidence: Evidence;
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  "us$": "USD",
  $: "USD",
  "€": "EUR",
  "£": "GBP",
  "¥": "JPY",
  "₹": "INR",
  "₼": "AZN",
  "₽": "RUB",
  "₩": "KRW",
  "₺": "TRY",
};
const CURRENCY_CODES = ["USD", "EUR", "GBP", "JPY", "INR", "AZN", "RUB", "CAD", "AUD", "CHF", "CNY", "KRW", "TRY", "SEK", "NOK", "PLN", "BRL", "MXN"];

const AMOUNT = String.raw`(\d{1,3}(?:[,\u00a0\u202f]\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
// Market sizes and revenues ("$10B", "$3 million") are not buyer prices.
const NOT_MAGNITUDE = String.raw`(?!\d)(?![.,]\d)(?!\s?(?:bn|billion|million|mn|trillion|[bBmMtT])\b)`;
const SYMBOL_FIRST = new RegExp(String.raw`(US\$|[$€£¥₹₼₽₩₺])\s?${AMOUNT}(\s?[kK]\b)?${NOT_MAGNITUDE}`, "g");
const CODE_FIRST = new RegExp(String.raw`\b(${CURRENCY_CODES.join("|")})\s?${AMOUNT}(\s?[kK]\b)?${NOT_MAGNITUDE}`, "g");
const CODE_AFTER = new RegExp(String.raw`${AMOUNT}(\s?[kK])?\s?(${CURRENCY_CODES.join("|")})\b`, "g");

const LABEL_PRICE_CONTEXT = /\b(price|prices|pricing|cost|costs|msrp|rrp|plans?|subscription|fees?|tiers?|starting|license|licence|purchase|retail|seat|value|affordability)\b/i;
const VALUE_PRICE_CONTEXT = /\b(price|priced|costs?|msrp|rrp|per month|per year|per user|per seat|monthly|annually|subscription|starts at|starting at)\b|\/\s?(mo|month|yr|year)\b/i;

const parseAmount = (raw: string, thousands: boolean): number => {
  const compact = raw.replace(/\s/g, "");
  let value: number;
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(compact)) value = Number(compact.replace(/,/g, ""));
  else if (/^\d+,\d{1,2}$/.test(compact)) value = Number(compact.replace(",", "."));
  else value = Number(compact.replace(/,/g, ""));
  return thousands ? value * 1000 : value;
};

export const detectPeriod = (text: string): BillingPeriod => {
  if (/\b(per|a|\/)\s?(mo|mon|month)\b|\bmonthly\b|\/\s?mo\b|\bpm\b/i.test(text)) return "month";
  if (/\b(per|a|\/)\s?(yr|year|annum)\b|\bannual(ly)?\b|\byearly\b|\/\s?yr\b|\bp\.?a\.?\b/i.test(text)) return "year";
  if (/\bone[-\s]?time\b|\blifetime\b|\bperpetual\b|\bmsrp\b|\brrp\b|\bretail\b|\bpurchase\b|\bbuy\b|\bstarting price\b|\blaunch price\b/i.test(text)) return "one_time";
  return "unknown";
};

type RawAmount = { amount: number; currency: string; index: number };

/** All explicit currency amounts in a string, in order of appearance. */
export const findAmounts = (text: string): RawAmount[] => {
  const found: RawAmount[] = [];
  for (const match of text.matchAll(SYMBOL_FIRST)) {
    const symbol = match[1].toLowerCase();
    found.push({ amount: parseAmount(match[2], Boolean(match[3])), currency: CURRENCY_SYMBOLS[symbol] ?? CURRENCY_SYMBOLS[match[1]] ?? "USD", index: match.index ?? 0 });
  }
  for (const match of text.matchAll(CODE_FIRST)) {
    found.push({ amount: parseAmount(match[2], Boolean(match[3])), currency: match[1].toUpperCase(), index: match.index ?? 0 });
  }
  for (const match of text.matchAll(CODE_AFTER)) {
    found.push({ amount: parseAmount(match[1], Boolean(match[2])), currency: match[3].toUpperCase(), index: match.index ?? 0 });
  }
  const seen = new Set<string>();
  return found
    .filter((item) => Number.isFinite(item.amount) && item.amount >= 0)
    .sort((x, y) => x.index - y.index)
    .filter((item) => {
      const key = `${item.amount}:${item.currency}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

const toMonthly = (amount: number, period: BillingPeriod): number | null =>
  period === "month" ? amount : period === "year" ? amount / 12 : null;

const FREE_PATTERN = /\bfree\s+(tier|plan|version|forever|edition)\b|\bfreemium\b|^\s*free\s*$|\bfree to use\b|\bhas a free\b/i;

export type EntityPricing = {
  points: PricePoint[];
  /** Lowest positive cited price — the entry point a buyer actually pays. */
  entry: PricePoint | null;
  hasFreeTier: boolean;
  freeTierEvidence: Evidence | null;
};

export type PriceSummary = {
  byEntity: Record<InsightEntityKey, EntityPricing>;
  comparable: boolean;
  /** Why the two entry prices can't be compared, when they can't. */
  reason: "missing_price" | "currency_mismatch" | "period_mismatch" | "unit_mismatch" | null;
  cheaper: InsightEntityKey | "tie" | null;
  /** How much more the pricier entry costs, in percent of the cheaper one. */
  differencePct: number | null;
};

const comparableBasis = (point: PricePoint) => (point.period === "month" || point.period === "year" ? "recurring" : point.period);
const basisAmount = (point: PricePoint) => point.monthly ?? point.amount;

export const extractPricing = (result: Pick<InsightResult, "categories">): PriceSummary => {
  const byEntity: Record<InsightEntityKey, EntityPricing> = {
    a: { points: [], entry: null, hasFreeTier: false, freeTierEvidence: null },
    b: { points: [], entry: null, hasFreeTier: false, freeTierEvidence: null },
  };

  for (const fact of allFacts(result)) {
    if (fact.entity !== "a" && fact.entity !== "b") continue;
    const context = `${fact.category} ${fact.label}`;
    const isPriceContext = LABEL_PRICE_CONTEXT.test(context) || VALUE_PRICE_CONTEXT.test(fact.value);
    if (!isPriceContext) continue;
    const bucket = byEntity[fact.entity];
    if (FREE_PATTERN.test(fact.value) || /\bfree\b/i.test(fact.label)) {
      bucket.hasFreeTier = true;
      bucket.freeTierEvidence ??= toEvidence(fact);
    }
    const amounts = findAmounts(fact.value);
    for (const { amount, currency, index } of amounts) {
      // Period words usually follow the amount ("$10/mo") — look there first.
      const tail = fact.value.slice(index, index + 40);
      const period = detectPeriod(tail) !== "unknown" ? detectPeriod(tail) : detectPeriod(`${fact.label} ${fact.value}`);
      const perSeat = /\b(per|\/)\s?(user|seat|member|editor|agent)\b/i.test(`${fact.label} ${fact.value}`);
      if (amount === 0) {
        bucket.hasFreeTier = true;
        bucket.freeTierEvidence ??= toEvidence(fact);
        continue;
      }
      bucket.points.push({
        entity: fact.entity,
        amount,
        currency,
        period,
        perSeat,
        monthly: toMonthly(amount, period),
        label: fact.label.trim(),
        raw: fact.value.trim(),
        evidence: toEvidence(fact),
      });
    }
  }

  for (const key of ENTITY_KEYS) {
    const points = byEntity[key].points;
    byEntity[key].entry =
      [...points].sort((x, y) => basisAmount(x) - basisAmount(y) || (y.evidence.confidence ?? 0) - (x.evidence.confidence ?? 0))[0] ?? null;
  }

  const a = byEntity.a.entry;
  const b = byEntity.b.entry;
  if (!a || !b) return { byEntity, comparable: false, reason: "missing_price", cheaper: null, differencePct: null };
  if (a.currency !== b.currency) {
    // Look for a same-currency, same-basis pair before giving up.
    const pair = findComparablePair(byEntity.a.points, byEntity.b.points);
    if (!pair) return { byEntity, comparable: false, reason: "currency_mismatch", cheaper: null, differencePct: null };
    byEntity.a.entry = pair[0];
    byEntity.b.entry = pair[1];
  } else if (comparableBasis(a) !== comparableBasis(b) || a.period === "unknown" || a.perSeat !== b.perSeat) {
    const pair = findComparablePair(byEntity.a.points, byEntity.b.points);
    if (!pair) return { byEntity, comparable: false, reason: a.perSeat !== b.perSeat ? "unit_mismatch" : "period_mismatch", cheaper: null, differencePct: null };
    byEntity.a.entry = pair[0];
    byEntity.b.entry = pair[1];
  }
  const va = basisAmount(byEntity.a.entry!);
  const vb = basisAmount(byEntity.b.entry!);
  if (va === vb) return { byEntity, comparable: true, reason: null, cheaper: "tie", differencePct: 0 };
  const cheaper: InsightEntityKey = va < vb ? "a" : "b";
  const [low, high] = va < vb ? [va, vb] : [vb, va];
  return { byEntity, comparable: true, reason: null, cheaper, differencePct: round(((high - low) / low) * 100, 1) };
};

const findComparablePair = (left: PricePoint[], right: PricePoint[]): [PricePoint, PricePoint] | null => {
  let best: [PricePoint, PricePoint] | null = null;
  for (const l of left) {
    for (const r of right) {
      if (l.currency !== r.currency) continue;
      if (l.perSeat !== r.perSeat) continue;
      if (l.period === "unknown" || r.period === "unknown") continue;
      if (comparableBasis(l) !== comparableBasis(r)) continue;
      if (!best || basisAmount(l) + basisAmount(r) < basisAmount(best[0]) + basisAmount(best[1])) best = [l, r];
    }
  }
  return best;
};

export type ValueForMoney = {
  available: boolean;
  reason: PriceSummary["reason"] | "missing_scores" | null;
  /** Quality points (0-100) per unit of currency on the comparable basis. */
  pointsPerUnit: Record<InsightEntityKey, number> | null;
  /** Value index scaled so the better-value option is 100. */
  index: Record<InsightEntityKey, number> | null;
  betterValue: InsightEntityKey | "tie" | null;
  basis: "monthly" | "one_time" | null;
  currency: string | null;
};

/**
 * Value for money = quality score ÷ entry price, on a shared basis. Scores are
 * the comparison's own dimension scores; the price is the cited entry price.
 */
export const computeValueForMoney = (
  scores: Partial<Record<InsightEntityKey, number>>,
  pricing: PriceSummary,
): ValueForMoney => {
  const unavailable = (reason: ValueForMoney["reason"]): ValueForMoney => ({
    available: false, reason, pointsPerUnit: null, index: null, betterValue: null, basis: null, currency: null,
  });
  if (!pricing.comparable) return unavailable(pricing.reason);
  const sa = scores.a;
  const sb = scores.b;
  if (typeof sa !== "number" || typeof sb !== "number") return unavailable("missing_scores");
  const pa = pricing.byEntity.a.entry!;
  const pb = pricing.byEntity.b.entry!;
  const ppuA = sa / basisAmount(pa);
  const ppuB = sb / basisAmount(pb);
  const top = Math.max(ppuA, ppuB);
  const index = { a: round((ppuA / top) * 100, 0), b: round((ppuB / top) * 100, 0) };
  const betterValue = Math.abs(ppuA - ppuB) / top < 0.02 ? "tie" : ppuA > ppuB ? "a" : "b";
  return {
    available: true,
    reason: null,
    pointsPerUnit: { a: round(ppuA, 3), b: round(ppuB, 3) },
    index,
    betterValue,
    basis: pa.monthly !== null ? "monthly" : "one_time",
    currency: pa.currency,
  };
};

export type TcoInput = { years: number; seats: number };
export type TcoResult = { total: number; currency: string; breakdown: string } | null;

/**
 * Total cost of ownership over a horizon from one cited price point. Excludes
 * taxes, upgrades, add-ons, discounts and running costs — the UI says so.
 */
export const computeTco = (point: PricePoint | null, { years, seats }: TcoInput): TcoResult => {
  if (!point || point.period === "unknown") return null;
  const horizon = Math.max(0, Math.min(years, 20));
  const units = point.perSeat ? Math.max(1, Math.min(Math.round(seats), 100_000)) : 1;
  if (point.period === "one_time") {
    return { total: round(point.amount * units, 2), currency: point.currency, breakdown: `${point.amount} × ${units}` };
  }
  const months = horizon * 12;
  const monthly = point.monthly ?? 0;
  return { total: round(monthly * months * units, 2), currency: point.currency, breakdown: `${round(monthly, 2)} × ${months} mo × ${units}` };
};

export const formatMoney = (amount: number, currency: string, locale = "en-US"): string => {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
};
