import type { EntityImage, EntityImageRole } from "../../../src/lib/entityImages.js";

export type { EntityImage, EntityImageRole };

export type ImageOrigin = "page" | "wikipedia" | "commons" | "openverse" | "stock";

export type ImageCandidate = {
  url: string;
  title: string;
  description?: string;
  role: EntityImageRole;
  origin: ImageOrigin;
  /** Human readable provider name stored on the image. */
  source: string;
  sourceUrl: string;
  width?: number;
  height?: number;
  license?: string;
  attribution?: string;
  /** Provider already attested mime/size/dimensions, so no network probe is needed. */
  verified?: boolean;
  /** Page og:image from an official host: accepted without a model call. */
  official?: boolean;
  /** True when the provider's matched article/title equals the entity name exactly. */
  exactTitle?: boolean;
  /** Provider specific follow-up (for example Unsplash download tracking). */
  trackUrl?: string;
};

export type ImageEntity = {
  name: string;
  type?: string;
  category?: string;
};

export type PageImageHint = {
  pageUrl: string;
  pageTitle: string;
  entityName: string;
  imageUrl: string;
};

export type ImageContext = {
  /** Fetches JSON from a fixed provider host; counts against the comparison's fetch budget. */
  fetchJson: (url: string, init?: { headers?: Record<string, string> }) => Promise<unknown | null>;
  signal: AbortSignal;
  now: () => Date;
};

export interface ImageProvider {
  name: string;
  /** Stock providers are only consulted for generic categories. */
  kind: "open" | "stock";
  isConfigured(): boolean;
  search(entity: ImageEntity, ctx: ImageContext): Promise<ImageCandidate[]>;
}
