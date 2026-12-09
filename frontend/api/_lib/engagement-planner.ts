/**
 * Push engagement planner — pure, deterministic given an injected RNG.
 *
 * Decides WHEN a user may be nudged (randomised gaps that stretch when
 * earlier nudges were ignored, local-time quiet hours, learned favourite
 * hour, weekly caps) and WHAT to suggest (a curated pool weighted by the
 * user's own research history). No I/O here so every rule is unit-testable;
 * `engagement-engine.ts` wires it to the database and web-push.
 */

export const FREQUENCIES = ["off", "light", "balanced", "lively"] as const;
export type EngagementFrequency = (typeof FREQUENCIES)[number];
export type EngagementLocale = "en" | "ru" | "az";
export type Rng = () => number;

export const isFrequency = (value: unknown): value is EngagementFrequency =>
  typeof value === "string" && (FREQUENCIES as readonly string[]).includes(value);

export const normalizeLocale = (value: unknown): EngagementLocale => {
  const lang = typeof value === "string" ? value.slice(0, 2).toLowerCase() : "";
  return lang === "ru" || lang === "az" ? lang : "en";
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ─── Timing profiles ────────────────────────────────────────────────────────

interface FrequencyProfile {
  /** Random gap between engagement pushes, before the ignored-streak stretch. */
  minGapMs: number;
  maxGapMs: number;
  /** Skip the nudge while the user has been in the app more recently than this. */
  minInactiveMs: number;
  /** Hard ceiling on engagement pushes in any rolling 7 days. */
  weeklyCap: number;
}

export const FREQUENCY_PROFILES: Record<Exclude<EngagementFrequency, "off">, FrequencyProfile> = {
  light: { minGapMs: 4 * DAY, maxGapMs: 7 * DAY, minInactiveMs: 36 * HOUR, weeklyCap: 2 },
  balanced: { minGapMs: 2 * DAY, maxGapMs: 4 * DAY, minInactiveMs: 18 * HOUR, weeklyCap: 3 },
  lively: { minGapMs: 1 * DAY, maxGapMs: 2.5 * DAY, minInactiveMs: 10 * HOUR, weeklyCap: 5 },
};

/** After this many consecutive ignored nudges the engine goes quiet until the user returns. */
export const DORMANT_AFTER_IGNORED = 8;
/** Each ignored nudge stretches the next gap by this fraction of the base gap. */
export const IGNORED_GAP_STRETCH = 0.75;
/** Ceiling for a stretched gap so a long streak never schedules years out. */
export const MAX_GAP_MS = 30 * DAY;

/** Local hours (inclusive start, exclusive end) in which engagement pushes may arrive. */
export const SEND_WINDOW = { startHour: 9, endHour: 21 } as const;

/** First nudge after a user enables notifications: soon, but not instantly. */
export const WELCOME_DELAY_MS = { min: 40 * 60_000, max: 150 * 60_000 } as const;
/** A finished comparison that has not been revisited after this long earns one reminder. */
export const REMINDER_AFTER_MS = 4 * HOUR;
export const REMINDER_MAX_AGE_MS = 48 * HOUR;
/** Inactivity (days) after which copy switches from "suggestion" to "win-back". */
export const WINBACK_AFTER_DAYS = 7;

// ─── Time zones ─────────────────────────────────────────────────────────────

export const isValidTimeZone = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function zonedParts(date: Date, timeZone: string): ZonedParts {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    formatterCache.set(timeZone, formatter);
  }
  const map: Record<string, number> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = Number(part.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
  };
}

export const resolveTimeZone = (value: string | null | undefined): string =>
  isValidTimeZone(value) ? value : "UTC";

export function localHour(date: Date, timeZone: string | null | undefined): number {
  return zonedParts(date, resolveTimeZone(timeZone)).hour;
}

/** The UTC instant at which `timeZone`'s wall clock reads `day`'s `hour:minute`. */
function zonedWallClockToDate(
  base: ZonedParts,
  dayOffset: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const wallAsUtc = Date.UTC(base.year, base.month - 1, base.day + dayOffset, hour, minute);
  // First guess assumes the offset at "now"; one correction pass absorbs DST jumps.
  let guess = new Date(wallAsUtc);
  for (let i = 0; i < 2; i += 1) {
    const seen = zonedParts(guess, timeZone);
    const seenAsUtc = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute);
    guess = new Date(guess.getTime() + (wallAsUtc - seenAsUtc));
  }
  return guess;
}

export const isInsideSendWindow = (date: Date, timeZone: string | null | undefined): boolean => {
  const hour = localHour(date, timeZone);
  return hour >= SEND_WINDOW.startHour && hour < SEND_WINDOW.endHour;
};

/**
 * Moves `target` into the user's local send window. Targets already inside
 * stay put; others move to the next window start plus a random 0–2h so a
 * batch of users in one timezone doesn't all fire at exactly 09:00.
 * When the user has a learned favourite hour, 60% of nudges are aimed at it.
 */
export function snapIntoSendWindow(
  target: Date,
  timeZone: string | null | undefined,
  preferredHour: number | null | undefined,
  rng: Rng,
): Date {
  const zone = resolveTimeZone(timeZone);
  const parts = zonedParts(target, zone);

  const wantsPreferred =
    typeof preferredHour === "number" &&
    preferredHour >= SEND_WINDOW.startHour &&
    preferredHour < SEND_WINDOW.endHour &&
    rng() < 0.6;

  if (wantsPreferred) {
    // Aim at the favourite hour (±40 min) on the target's local day, or the next day.
    const jitterMinutes = Math.floor(rng() * 80) - 40;
    let candidate = zonedWallClockToDate(parts, 0, preferredHour as number, 30 + jitterMinutes, zone);
    if (candidate.getTime() < target.getTime() - 2 * HOUR) {
      candidate = zonedWallClockToDate(parts, 1, preferredHour as number, 30 + jitterMinutes, zone);
    }
    return candidate;
  }

  if (isInsideSendWindow(target, zone)) return target;

  const jitterMinutes = Math.floor(rng() * 120);
  const sameDayStart = zonedWallClockToDate(parts, 0, SEND_WINDOW.startHour, jitterMinutes, zone);
  if (parts.hour < SEND_WINDOW.startHour && sameDayStart.getTime() >= target.getTime()) {
    return sameDayStart;
  }
  return zonedWallClockToDate(parts, 1, SEND_WINDOW.startHour, jitterMinutes, zone);
}

export interface ScheduleInput {
  now: Date;
  frequency: Exclude<EngagementFrequency, "off">;
  ignoredStreak: number;
  timeZone: string | null | undefined;
  preferredHour: number | null | undefined;
}

/** When the next engagement push may go out, after one was just sent (or skipped). */
export function planNextEligibleAt(input: ScheduleInput, rng: Rng): Date {
  const profile = FREQUENCY_PROFILES[input.frequency];
  const baseGap = profile.minGapMs + rng() * (profile.maxGapMs - profile.minGapMs);
  const stretched = Math.min(
    MAX_GAP_MS,
    baseGap * (1 + IGNORED_GAP_STRETCH * Math.max(0, input.ignoredStreak)),
  );
  return snapIntoSendWindow(
    new Date(input.now.getTime() + stretched),
    input.timeZone,
    input.preferredHour,
    rng,
  );
}

/** First nudge for a newly subscribed user. */
export function planWelcomeAt(now: Date, timeZone: string | null | undefined, rng: Rng): Date {
  const delay = WELCOME_DELAY_MS.min + rng() * (WELCOME_DELAY_MS.max - WELCOME_DELAY_MS.min);
  return snapIntoSendWindow(new Date(now.getTime() + delay), timeZone, null, rng);
}

export function isDormant(ignoredStreak: number): boolean {
  return ignoredStreak >= DORMANT_AFTER_IGNORED;
}

export interface SendGateInput {
  now: Date;
  frequency: EngagementFrequency;
  lastActiveAt: Date | null;
  sentInLast7Days: number;
  ignoredStreak: number;
  timeZone: string | null | undefined;
}

/** Flat shape: the project compiles without strictNullChecks, so unions on `ok` don't narrow. */
export interface SendGate {
  ok: boolean;
  reason?: "off" | "dormant" | "recently-active" | "weekly-cap" | "quiet-hours";
}

/** Final check right before sending. Anything but `ok` means "reschedule, don't send". */
export function evaluateSendGate(input: SendGateInput): SendGate {
  if (input.frequency === "off") return { ok: false, reason: "off" };
  if (isDormant(input.ignoredStreak)) return { ok: false, reason: "dormant" };
  const profile = FREQUENCY_PROFILES[input.frequency];
  if (input.lastActiveAt && input.now.getTime() - input.lastActiveAt.getTime() < profile.minInactiveMs) {
    return { ok: false, reason: "recently-active" };
  }
  if (input.sentInLast7Days >= profile.weeklyCap) return { ok: false, reason: "weekly-cap" };
  if (!isInsideSendWindow(input.now, input.timeZone)) return { ok: false, reason: "quiet-hours" };
  return { ok: true };
}

/** Most common local hour among the user's recent notification opens (ties → latest). */
export function learnPreferredHour(
  openedAt: Date[],
  timeZone: string | null | undefined,
): number | null {
  if (openedAt.length < 2) return null;
  const counts = new Map<number, number>();
  for (const date of openedAt) {
    const hour = localHour(date, timeZone);
    if (hour < SEND_WINDOW.startHour || hour >= SEND_WINDOW.endHour) continue;
    counts.set(hour, (counts.get(hour) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const [hour, count] of counts) {
    if (count > bestCount || (count === bestCount && best !== null && hour > best)) {
      best = hour;
      bestCount = count;
    }
  }
  return best;
}

// ─── Suggestion pool ────────────────────────────────────────────────────────

export interface SuggestionTemplate {
  a: string;
  b: string;
  category: string;
}

export interface Suggestion extends SuggestionTemplate {
  query: string;
}

const pair = (category: string, ...items: Array<[string, string]>): SuggestionTemplate[] =>
  items.map(([a, b]) => ({ a, b, category }));

/** Evergreen, uncontroversial pairs. Politics and sensitive topics are intentionally absent. */
export const SUGGESTION_POOL: SuggestionTemplate[] = [
  ...pair("developer_tool", ["React", "Vue"], ["Postgres", "MySQL"], ["Vercel", "Netlify"], ["Bun", "Node.js"], ["Drizzle", "Prisma"], ["Tailwind CSS", "CSS Modules"]),
  ...pair("ai_tool", ["ChatGPT", "Claude"], ["Cursor", "GitHub Copilot"], ["Midjourney", "DALL·E"], ["Perplexity", "Google Search"]),
  ...pair("software", ["Notion", "Obsidian"], ["Slack", "Microsoft Teams"], ["Figma", "Sketch"], ["Linear", "Jira"], ["1Password", "Bitwarden"]),
  ...pair("product", ["iPhone 16", "Pixel 9"], ["AirPods Pro", "Sony WF-1000XM5"], ["Kindle", "Kobo"], ["MacBook Air", "Dell XPS 13"]),
  ...pair("company_service", ["Stripe", "PayPal"], ["Spotify", "Apple Music"], ["Netflix", "Disney+"], ["Uber", "Bolt"]),
  ...pair("place", ["Lisbon", "Barcelona"], ["Baku", "Tbilisi"], ["Berlin", "Amsterdam"], ["Istanbul", "Dubai"]),
  ...pair("education", ["Coursera", "Udemy"], ["Duolingo", "Babbel"], ["Khan Academy", "Brilliant"]),
  ...pair("career", ["Product manager", "Data analyst"], ["Freelancing", "Full-time job"], ["UX designer", "Frontend developer"]),
  ...pair("finance_info", ["Wise", "Revolut"], ["ETF", "Index fund"], ["Renting", "Buying a home"]),
  ...pair("health_fitness", ["Running", "Cycling"], ["Mediterranean diet", "Keto"], ["Yoga", "Pilates"]),
  ...pair("method_framework", ["Scrum", "Kanban"], ["OKRs", "KPIs"], ["Pomodoro", "Time blocking"]),
  ...pair("technical_standard", ["USB-C", "Thunderbolt"], ["Wi-Fi 6E", "Wi-Fi 7"], ["OLED", "Mini-LED"]),
  ...pair("entertainment_media", ["PlayStation 5", "Xbox Series X"], ["Marvel", "DC"], ["Nintendo Switch", "Steam Deck"]),
  ...pair("food_drink", ["Espresso", "Drip coffee"], ["Matcha", "Coffee"], ["Olive oil", "Butter"]),
  ...pair("science_nature", ["Solar power", "Wind power"], ["Electric cars", "Hybrids"]),
  ...pair("home_lifestyle", ["Roborock", "Dyson"], ["Air fryer", "Oven"], ["IKEA", "Local furniture makers"]),
  ...pair("sports", ["Formula 1", "MotoGP"], ["Tennis", "Padel"]),
];

const normalizeText = (value: string) =>
  value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const suggestionQuery = (template: SuggestionTemplate): string => `${template.a} vs ${template.b}`;

export interface HistoryItem {
  query: string;
  category: string | null;
  createdAt: Date;
}

export interface SuggestionContext {
  now: Date;
  history: HistoryItem[];
  /** Categories whose earlier suggestions the user actually opened. */
  openedCategories?: string[];
  /** Queries already suggested recently — never repeated. */
  recentlySuggested?: string[];
  count: number;
}

const HISTORY_HALF_LIFE_DAYS = 45;

/** True when the user already compared (both sides of) this pair. */
function alreadyCompared(template: SuggestionTemplate, history: HistoryItem[]): boolean {
  const a = normalizeText(template.a);
  const b = normalizeText(template.b);
  return history.some((item) => {
    const q = normalizeText(item.query);
    return q.includes(a) && q.includes(b);
  });
}

export function categoryWeights(ctx: Pick<SuggestionContext, "now" | "history" | "openedCategories">): Map<string, number> {
  const weights = new Map<string, number>();
  for (const item of ctx.history) {
    if (!item.category) continue;
    const ageDays = Math.max(0, (ctx.now.getTime() - item.createdAt.getTime()) / DAY);
    const decay = Math.pow(0.5, ageDays / HISTORY_HALF_LIFE_DAYS);
    weights.set(item.category, (weights.get(item.category) ?? 0) + 3 * decay);
  }
  for (const category of ctx.openedCategories ?? []) {
    weights.set(category, (weights.get(category) ?? 0) + 2);
  }
  return weights;
}

/**
 * Weighted draw without replacement. Every category keeps a base weight of 1
 * so users still discover new areas; categories they actually research are
 * boosted. At most one pick per category until the pool runs short.
 */
export function pickSuggestions(ctx: SuggestionContext, rng: Rng, pool: SuggestionTemplate[] = SUGGESTION_POOL): Suggestion[] {
  const weights = categoryWeights(ctx);
  const blocked = new Set((ctx.recentlySuggested ?? []).map(normalizeText));

  let candidates = pool.filter(
    (template) => !alreadyCompared(template, ctx.history) && !blocked.has(normalizeText(suggestionQuery(template))),
  );
  if (candidates.length === 0) candidates = pool.filter((template) => !alreadyCompared(template, ctx.history));
  if (candidates.length === 0) candidates = [...pool];

  const picked: Suggestion[] = [];
  const usedCategories = new Set<string>();

  while (picked.length < ctx.count && candidates.length > 0) {
    const eligible = candidates.filter((c) => !usedCategories.has(c.category) || candidates.every((x) => usedCategories.has(x.category)));
    const scored = eligible.map((template) => ({ template, weight: 1 + (weights.get(template.category) ?? 0) }));
    const total = scored.reduce((sum, item) => sum + item.weight, 0);
    let roll = rng() * total;
    let chosen = scored[scored.length - 1];
    for (const item of scored) {
      roll -= item.weight;
      if (roll <= 0) {
        chosen = item;
        break;
      }
    }
    picked.push({ ...chosen.template, query: suggestionQuery(chosen.template) });
    usedCategories.add(chosen.template.category);
    candidates = candidates.filter((c) => c !== chosen.template);
  }

  return picked;
}

// ─── Copy ───────────────────────────────────────────────────────────────────

export type EngagementKind = "engage.welcome" | "engage.suggest" | "engage.winback" | "comparison.reminder";

export interface CopyInput {
  locale: EngagementLocale;
  kind: EngagementKind;
  suggestions: Suggestion[];
  /** Days since the user was last active (win-back copy). */
  inactiveDays?: number;
  /** Original query of the finished comparison (reminder copy). */
  comparisonQuery?: string;
  /** True when the suggestions were weighted by the user's own history. */
  personalized: boolean;
}

export interface EngagementCopy {
  title: string;
  body: string;
  variant: string;
}

const clip = (value: string, max: number) =>
  value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;

const list = (items: Suggestion[], max = 3) => items.slice(0, max).map((item) => item.query).join("  ·  ");

type CopyFactory = (input: CopyInput) => { title: string; body: string };

const COPY: Record<EngagementLocale, Record<EngagementKind, Record<string, CopyFactory>>> = {
  en: {
    "engage.welcome": {
      a: (i) => ({ title: "Your first comparison is one tap away", body: `Try ${list(i.suggestions)} — sourced answers in about a minute.` }),
      b: (i) => ({ title: "Notifications are on. Now pick a fight.", body: `Start with ${i.suggestions[0]?.query}. We'll ping you the moment it's done.` }),
    },
    "engage.suggest": {
      a: (i) => ({
        title: i.personalized ? `Next up: ${i.suggestions[0]?.query}` : `Quick one: ${i.suggestions[0]?.query}`,
        body: i.personalized ? "Based on what you've been researching — worth a side-by-side." : "Cited sources, a scored verdict, about a minute.",
      }),
      b: (i) => ({ title: "Still deciding?", body: `Compare ${list(i.suggestions, 2)} — whichever you're curious about.` }),
      c: (i) => ({ title: `${i.suggestions[0]?.query}?`, body: "SideBy can settle it with sources. Tap to start." }),
    },
    "engage.winback": {
      a: (i) => ({ title: "Still deciding?", body: `It's been ${i.inactiveDays ?? 7} days. Try ${list(i.suggestions)} whenever you're ready.` }),
      b: (i) => ({ title: "SideBy misses a good debate", body: `Pick one: ${list(i.suggestions)}.` }),
    },
    "comparison.reminder": {
      a: (i) => ({ title: "Your comparison is waiting", body: `"${clip(i.comparisonQuery ?? "", 100)}" finished earlier. Open it to see the verdict.` }),
      b: (i) => ({ title: "We finished your research", body: `"${clip(i.comparisonQuery ?? "", 100)}" has a verdict ready for you.` }),
    },
  },
  ru: {
    "engage.welcome": {
      a: (i) => ({ title: "Первое сравнение — в одно касание", body: `Попробуйте: ${list(i.suggestions)}. Ответ с источниками примерно за минуту.` }),
      b: (i) => ({ title: "Уведомления включены. Что сравним?", body: `Начните с «${i.suggestions[0]?.query}». Мы сообщим, как только всё будет готово.` }),
    },
    "engage.suggest": {
      a: (i) => ({
        title: i.personalized ? `Дальше: ${i.suggestions[0]?.query}` : `Быстрое сравнение: ${i.suggestions[0]?.query}`,
        body: i.personalized ? "По вашим недавним исследованиям — стоит сравнить." : "Источники, оценки и вердикт — примерно за минуту.",
      }),
      b: (i) => ({ title: "Всё ещё выбираете?", body: `Сравните ${list(i.suggestions, 2)} — что интереснее.` }),
      c: (i) => ({ title: `${i.suggestions[0]?.query}?`, body: "SideBy ответит с источниками. Нажмите, чтобы начать." }),
    },
    "engage.winback": {
      a: (i) => ({ title: "Всё ещё выбираете?", body: `Прошло ${i.inactiveDays ?? 7} дн. Попробуйте ${list(i.suggestions)}.` }),
      b: (i) => ({ title: "SideBy скучает по хорошему спору", body: `Выберите: ${list(i.suggestions)}.` }),
    },
    "comparison.reminder": {
      a: (i) => ({ title: "Ваше сравнение ждёт вас", body: `«${clip(i.comparisonQuery ?? "", 100)}» готово. Откройте, чтобы увидеть вердикт.` }),
      b: (i) => ({ title: "Мы закончили исследование", body: `У «${clip(i.comparisonQuery ?? "", 100)}» есть готовый вердикт.` }),
    },
  },
  az: {
    "engage.welcome": {
      a: (i) => ({ title: "İlk müqayisəniz bir toxunuşdadır", body: `Sınayın: ${list(i.suggestions)}. Mənbələrlə cavab təxminən bir dəqiqəyə.` }),
      b: (i) => ({ title: "Bildirişlər aktivdir. Nəyi müqayisə edək?", body: `“${i.suggestions[0]?.query}” ilə başlayın. Hazır olan kimi xəbər verəcəyik.` }),
    },
    "engage.suggest": {
      a: (i) => ({
        title: i.personalized ? `Növbəti: ${i.suggestions[0]?.query}` : `Sürətli müqayisə: ${i.suggestions[0]?.query}`,
        body: i.personalized ? "Son araşdırmalarınıza əsasən — baxmağa dəyər." : "Mənbələr, qiymətləndirmə və yekun — təxminən bir dəqiqə.",
      }),
      b: (i) => ({ title: "Hələ də seçirsiniz?", body: `Müqayisə edin: ${list(i.suggestions, 2)}.` }),
      c: (i) => ({ title: `${i.suggestions[0]?.query}?`, body: "SideBy mənbələrlə cavab verər. Başlamaq üçün toxunun." }),
    },
    "engage.winback": {
      a: (i) => ({ title: "Hələ də seçirsiniz?", body: `${i.inactiveDays ?? 7} gün keçdi. Sınayın: ${list(i.suggestions)}.` }),
      b: (i) => ({ title: "SideBy yaxşı müzakirəni darıxıb", body: `Birini seçin: ${list(i.suggestions)}.` }),
    },
    "comparison.reminder": {
      a: (i) => ({ title: "Müqayisəniz sizi gözləyir", body: `“${clip(i.comparisonQuery ?? "", 100)}” hazırdır. Yekunu görmək üçün açın.` }),
      b: (i) => ({ title: "Araşdırmanı bitirdik", body: `“${clip(i.comparisonQuery ?? "", 100)}” üçün yekun hazırdır.` }),
    },
  },
};

/** Picks a template, avoiding the variant the user saw last time for this kind. */
export function buildEngagementCopy(input: CopyInput, rng: Rng, lastVariant?: string | null): EngagementCopy {
  const variants = COPY[input.locale][input.kind];
  const keys = Object.keys(variants);
  const fresh = keys.filter((key) => key !== lastVariant);
  const pool = fresh.length > 0 ? fresh : keys;
  const variant = pool[Math.floor(rng() * pool.length)] ?? keys[0];
  const { title, body } = variants[variant](input);
  return { title: clip(title, 80), body: clip(body, 160), variant };
}

/** Deep link that pre-fills the composer. Always an app-relative path. */
export function composeUrl(suggestion: Suggestion | undefined): string {
  if (!suggestion) return "/app/comparisons";
  return `/app/comparisons?q=${encodeURIComponent(suggestion.query)}`;
}

export function chooseEngagementKind(params: {
  welcomeSent: boolean;
  inactiveDays: number | null;
}): Exclude<EngagementKind, "comparison.reminder"> {
  if (!params.welcomeSent) return "engage.welcome";
  if ((params.inactiveDays ?? 0) >= WINBACK_AFTER_DAYS) return "engage.winback";
  return "engage.suggest";
}
