-- Research workspace expansion: collections, priority profiles, comparison
-- templates, team votes, fact flags, price alerts and in-app notifications.
--
-- Every table is owned by a Clerk user (users.id) and cascades with it, so
-- account deletion removes the data. Comparison-scoped tables cascade with
-- the comparison. Authorization is enforced in the API layer
-- (api/_lib/db-auth.ts); these constraints only keep the data well-formed.

-- ─── Collections ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text,
  color text NOT NULL DEFAULT 'amber',
  is_public boolean NOT NULL DEFAULT false,
  share_slug text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT collections_name_length_check CHECK (char_length(name) BETWEEN 1 AND 80),
  CONSTRAINT collections_description_length_check CHECK (description IS NULL OR char_length(description) <= 500),
  CONSTRAINT collections_public_slug_check CHECK (NOT is_public OR share_slug IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS collections_owner_idx ON collections(owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS collections_workspace_idx ON collections(workspace_id);

CREATE TABLE IF NOT EXISTS collection_items (
  collection_id uuid NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  comparison_id uuid NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
  added_by text NOT NULL,
  note text,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, comparison_id),
  CONSTRAINT collection_items_note_length_check CHECK (note IS NULL OR char_length(note) <= 500)
);
CREATE INDEX IF NOT EXISTS collection_items_comparison_idx ON collection_items(comparison_id);

-- ─── Priority profiles (personalized criteria) ──────────────────────────────
CREATE TABLE IF NOT EXISTS priority_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  weights jsonb NOT NULL DEFAULT '{}'::jsonb,
  must_haves jsonb NOT NULL DEFAULT '[]'::jsonb,
  budget jsonb,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT priority_profiles_name_length_check CHECK (char_length(name) BETWEEN 1 AND 60)
);
CREATE UNIQUE INDEX IF NOT EXISTS priority_profiles_user_name_uniq ON priority_profiles(user_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS priority_profiles_one_default_uniq ON priority_profiles(user_id) WHERE is_default;

-- ─── Comparison templates ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS comparison_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'general_research',
  query_pattern text NOT NULL,
  criteria jsonb NOT NULL DEFAULT '[]'::jsonb,
  weights jsonb NOT NULL DEFAULT '{}'::jsonb,
  must_haves jsonb NOT NULL DEFAULT '[]'::jsonb,
  shared_with_workspace boolean NOT NULL DEFAULT false,
  usage_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comparison_templates_name_length_check CHECK (char_length(name) BETWEEN 1 AND 80),
  CONSTRAINT comparison_templates_pattern_length_check CHECK (char_length(query_pattern) BETWEEN 3 AND 300)
);
CREATE INDEX IF NOT EXISTS comparison_templates_user_idx ON comparison_templates(user_id);
CREATE INDEX IF NOT EXISTS comparison_templates_workspace_idx ON comparison_templates(workspace_id) WHERE shared_with_workspace;

-- ─── Team decision votes ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS comparison_votes (
  comparison_id uuid NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  choice text NOT NULL,
  rationale text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comparison_id, user_id),
  CONSTRAINT comparison_votes_choice_check CHECK (choice IN ('a', 'b', 'abstain')),
  CONSTRAINT comparison_votes_rationale_length_check CHECK (rationale IS NULL OR char_length(rationale) <= 500)
);

-- ─── Fact flags ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fact_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comparison_id uuid NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fact_key text NOT NULL,
  entity text NOT NULL,
  fact_label text NOT NULL,
  reason text NOT NULL,
  note text,
  status text NOT NULL DEFAULT 'open',
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fact_flags_reason_check CHECK (reason IN ('outdated', 'incorrect', 'unsupported', 'other')),
  CONSTRAINT fact_flags_status_check CHECK (status IN ('open', 'resolved')),
  CONSTRAINT fact_flags_entity_check CHECK (entity IN ('a', 'b')),
  CONSTRAINT fact_flags_note_length_check CHECK (note IS NULL OR char_length(note) <= 500)
);
CREATE INDEX IF NOT EXISTS fact_flags_comparison_idx ON fact_flags(comparison_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS fact_flags_one_open_per_user_uniq ON fact_flags(comparison_id, user_id, fact_key) WHERE status = 'open';

-- ─── Price alerts ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS price_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comparison_id uuid NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
  entity text NOT NULL,
  entity_name text NOT NULL,
  condition text NOT NULL,
  target_amount numeric(14, 2),
  currency text,
  baseline_amount numeric(14, 2),
  last_seen_amount numeric(14, 2),
  last_seen_currency text,
  last_seen_period text,
  last_checked_at timestamptz,
  triggered_at timestamptz,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT price_alerts_entity_check CHECK (entity IN ('a', 'b')),
  CONSTRAINT price_alerts_condition_check CHECK (condition IN ('below', 'above', 'any_change')),
  CONSTRAINT price_alerts_status_check CHECK (status IN ('active', 'triggered', 'paused')),
  CONSTRAINT price_alerts_target_check CHECK (condition = 'any_change' OR (target_amount IS NOT NULL AND target_amount >= 0 AND currency IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS price_alerts_user_idx ON price_alerts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS price_alerts_active_idx ON price_alerts(comparison_id) WHERE status = 'active';

-- ─── In-app notifications ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_link_check CHECK (link IS NULL OR link LIKE '/%')
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_unread_idx ON notifications(user_id) WHERE read_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_uniq ON notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
