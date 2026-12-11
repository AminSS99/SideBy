-- Proactive discoveries ("We found something for you").
-- One row per discovery ever surfaced to a user. The unique (user, dedupe_key)
-- index is what guarantees the same discovery is never shown twice; the
-- timestamps are the feedback loop (shown / pushed / opened / dismissed /
-- not interested). Copy is NOT stored: it is rendered from `payload` + `variant`
-- in the viewer's language. Safe to re-run; adds only new objects.
-- Cascades with the user (and with the comparison) so account deletion and
-- comparison deletion remove these rows.

CREATE TABLE IF NOT EXISTS discoveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comparison_id uuid REFERENCES comparisons(id) ON DELETE CASCADE,
  kind text NOT NULL,
  dedupe_key text NOT NULL,
  variant smallint NOT NULL DEFAULT 0,
  score real NOT NULL DEFAULT 0,
  url text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  shown_at timestamptz,
  pushed_at timestamptz,
  opened_at timestamptz,
  dismissed_at timestamptz,
  not_interested_at timestamptz,
  CONSTRAINT discoveries_kind_check CHECK (char_length(kind) BETWEEN 1 AND 40),
  CONSTRAINT discoveries_url_check CHECK (url LIKE '/%' AND url NOT LIKE '//%')
);

CREATE UNIQUE INDEX IF NOT EXISTS discoveries_user_dedupe_unique_idx
  ON discoveries(clerk_user_id, dedupe_key);
CREATE INDEX IF NOT EXISTS discoveries_user_created_idx
  ON discoveries(clerk_user_id, created_at DESC);

-- Per-account switch under Settings > Notifications > Smart suggestions.
-- A missing row means "on" (the user's frequency choice still applies, and
-- "off" there silences discoveries entirely).
CREATE TABLE IF NOT EXISTS discovery_preferences (
  clerk_user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
