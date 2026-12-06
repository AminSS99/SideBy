/**
 * Typed client for the research-workspace endpoints. Thin wrapper over
 * `apiFetch` (auth, CSRF, retries, error reporting) that parses JSON.
 */
import { apiFetch } from "@/lib/api";
import { buildApiUrl } from "@/config/env";
import type { LeaderboardRow } from "@/lib/insights";
import type { ResearchPreferences } from "@/lib/researchPreferences";

export async function apiJson<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const response = await apiFetch(buildApiUrl(path), {
    method: init.method ?? "GET",
    signal: init.signal,
    ...(init.body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) } : {}),
  });
  return (await response.json()) as T;
}

export type PriorityProfile = {
  id: string;
  name: string;
  description: string | null;
  weights: Record<string, number>;
  mustHaves: string[];
  budget: { amount: number; currency: string; period: "one_time" | "month" | "year" } | null;
  isDefault: boolean;
  updatedAt: string;
};

export type CollectionSummary = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  isPublic: boolean;
  shareSlug: string | null;
  itemCount?: number;
  containsComparison?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CollectionItem = {
  comparisonId: string;
  query: string;
  slug: string;
  status: string;
  visibility: string;
  entityA: string | null;
  entityB: string | null;
  bestOverall: string | null;
  note: string | null;
  updatedAt: string;
  addedAt: string;
};

export type CollectionDetail = {
  collection: CollectionSummary;
  items: CollectionItem[];
  leaderboard: LeaderboardRow[];
  hiddenCount: number;
};

export type PublicCollection = {
  collection: { name: string; description: string | null; color: string; updatedAt: string };
  items: CollectionItem[];
  leaderboard: LeaderboardRow[];
};

export type UserTemplate = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  queryPattern: string;
  criteria: string[];
  weights: Record<string, number>;
  mustHaves: string[];
  workspaceId: string | null;
  sharedWithWorkspace: boolean;
  usageCount: number;
  isOwner: boolean;
  updatedAt: string;
};

export type PriceAlert = {
  id: string;
  comparisonId: string;
  comparisonTitle: string | null;
  entity: "a" | "b";
  entityName: string;
  condition: "below" | "above" | "any_change";
  targetAmount: number | null;
  currency: string | null;
  baselineAmount: number | null;
  lastSeenAmount: number | null;
  lastSeenCurrency: string | null;
  lastSeenPeriod: string | null;
  lastCheckedAt: string | null;
  triggeredAt: string | null;
  status: "active" | "triggered" | "paused";
  createdAt: string;
};

export type AppNotification = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  createdAt: string;
};

export type VoteState = {
  tally: { a: number; b: number; abstain: number; total: number; leader: "a" | "b" | "tie" | null };
  ballots: Array<{ isMine: boolean; name: string | null; choice: "a" | "b" | "abstain"; rationale: string | null; updatedAt: string }>;
  myVote: "a" | "b" | "abstain" | null;
  canFinalize: boolean;
};

export type FactFlag = {
  id: string;
  factKey: string;
  entity: "a" | "b";
  factLabel: string;
  reason: "outdated" | "incorrect" | "unsupported" | "other";
  note: string | null;
  status: "open" | "resolved";
  authorName: string | null;
  isMine: boolean;
  canManage: boolean;
  createdAt: string;
};

export type ActivityEvent = {
  id: string;
  type: "note" | "decision" | "vote" | "flag" | "flag_resolved" | "version";
  actor: string | null;
  isMine: boolean;
  summary: string;
  at: string;
};

export type RelatedItem = { id?: string; slug: string; query: string; entityA: string | null; entityB: string | null; samePair: boolean; updatedAt: string };

export type LibraryItem = {
  id: string;
  query: string;
  slug: string;
  status: string;
  visibility: string;
  isFavorited: boolean;
  category: string;
  sourceCount: number;
  factsCount: number;
  confidence: number | null;
  cost: number | null;
  entityA: string | null;
  entityB: string | null;
  bestOverall: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LibraryPage = {
  items: LibraryItem[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
  facets: { categories: Array<{ key: string; count: number }>; statuses: Array<{ key: string; count: number }> };
};

export type AiLedger = {
  days: number;
  daily: Array<{ day: string; cost: number; tokens: number; comparisons: number }>;
  categories: Array<{ category: string; cost: number; comparisons: number }>;
  top: Array<{ id: string; query: string; status: string; cost: number; tokensIn: number | null; tokensOut: number | null; searches: number | null; createdAt: string }>;
  totals: { cost: number; tokensIn: number; tokensOut: number; searches: number; comparisons: number; reused: number; averageCost: number };
};

export type { ResearchPreferences };

export const studioKeys = {
  profiles: ["studio", "profiles"] as const,
  preferences: ["studio", "preferences"] as const,
  collections: (comparisonId?: string) => ["studio", "collections", comparisonId ?? "all"] as const,
  collection: (id: string) => ["studio", "collection", id] as const,
  templates: ["studio", "templates"] as const,
  alerts: (comparisonId?: string) => ["studio", "alerts", comparisonId ?? "all"] as const,
  notifications: ["studio", "notifications"] as const,
  votes: (id: string) => ["studio", "votes", id] as const,
  flags: (id: string) => ["studio", "flags", id] as const,
  activity: (id: string) => ["studio", "activity", id] as const,
  related: (id: string) => ["studio", "related", id] as const,
  priceHistory: (id: string) => ["studio", "price-history", id] as const,
  ledger: (days: number) => ["studio", "ledger", days] as const,
};
