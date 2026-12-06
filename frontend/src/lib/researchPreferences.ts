/**
 * Research preferences shared by the client and the API: how value, cost of
 * ownership and recommendations are framed for this user. Stored under
 * `user_settings.preferences.research`.
 */
import { z } from "zod";

export const PERSONAS = ["general", "developer", "student", "business", "creator", "family", "enthusiast"] as const;
export type Persona = (typeof PERSONAS)[number];

export const ResearchPreferencesSchema = z.object({
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).default("USD"),
  persona: z.enum(PERSONAS).default("general"),
  units: z.enum(["metric", "imperial"]).default("metric"),
  tcoYears: z.number().int().min(1).max(10).default(3),
  seats: z.number().int().min(1).max(10_000).default(1),
  showTransparencyLabels: z.boolean().default(true),
  autoCheckPriceAlerts: z.boolean().default(true),
});

export type ResearchPreferences = z.infer<typeof ResearchPreferencesSchema>;

export const DEFAULT_RESEARCH_PREFERENCES: ResearchPreferences = ResearchPreferencesSchema.parse({});

/** Tolerant read: invalid or missing stored fields fall back to defaults individually. */
export const readResearchPreferences = (stored: unknown): ResearchPreferences => {
  const source = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  const shape = ResearchPreferencesSchema.shape;
  for (const key of Object.keys(shape) as Array<keyof typeof shape>) {
    const parsed = shape[key].safeParse(source[key]);
    out[key] = parsed.success ? parsed.data : DEFAULT_RESEARCH_PREFERENCES[key];
  }
  return out as ResearchPreferences;
};

export const COMMON_CURRENCIES = ["USD", "EUR", "GBP", "AZN", "RUB", "TRY", "INR", "JPY", "CAD", "AUD", "CHF"] as const;
