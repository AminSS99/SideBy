import { z } from "zod";

export const ENTITY_IMAGE_ROLES = ["product", "photo", "place", "internals", "diagram", "screenshot", "logo"] as const;
export type EntityImageRole = (typeof ENTITY_IMAGE_ROLES)[number];

/** Hard ceiling regardless of configuration; the server default is lower. */
export const ENTITY_IMAGE_HARD_MAX = 6;

const httpsUrl = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  });

export const EntityImageSchema = z.object({
  url: httpsUrl,
  role: z.enum(ENTITY_IMAGE_ROLES),
  alt: z.string().trim().min(1).max(200),
  source: z.string().trim().min(1).max(60),
  sourceUrl: httpsUrl,
  width: z.number().int().positive().max(100_000).optional(),
  height: z.number().int().positive().max(100_000).optional(),
  license: z.string().trim().max(80).optional(),
  attribution: z.string().trim().max(240).optional(),
  fetchedAt: z.string().max(40),
});

export type EntityImage = z.infer<typeof EntityImageSchema>;

/** Defensive read of untrusted stored JSON: invalid items are dropped, never thrown. */
export function readEntityImages(value: unknown, max = ENTITY_IMAGE_HARD_MAX): EntityImage[] {
  if (!Array.isArray(value)) return [];
  const images: EntityImage[] = [];
  for (const item of value) {
    const parsed = EntityImageSchema.safeParse(item);
    if (parsed.success) images.push(parsed.data);
    if (images.length >= Math.min(max, ENTITY_IMAGE_HARD_MAX)) break;
  }
  return images;
}
