-- Push engagement engine: per-user scheduling state and a delivery log used for
-- caps, de-duplication and open tracking (which feeds the timing algorithm).
-- Safe to re-run. Cascades with the user so account deletion removes both.

CREATE TABLE IF NOT EXISTS push_engagement_state (
  clerk_user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  frequency text NOT NULL DEFAULT 'balanced',
  allow_results boolean NOT NULL DEFAULT true,
  allow_suggestions boolean NOT NULL DEFAULT true,
  allow_reminders boolean NOT NULL DEFAULT true,
  timezone text,
  locale text NOT NULL DEFAULT 'en',
  last_active_at timestamptz,
  last_engagement_at timestamptz,
  next_eligible_at timestamptz,
  engagement_sent_count integer NOT NULL DEFAULT 0,
  ignored_streak integer NOT NULL DEFAULT 0,
  welcome_sent_at timestamptz,
  preferred_hour smallint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_engagement_frequency_check CHECK (frequency IN ('off', 'light', 'balanced', 'lively')),
  CONSTRAINT push_engagement_hour_check CHECK (preferred_hour IS NULL OR preferred_hour BETWEEN 0 AND 23)
);

CREATE INDEX IF NOT EXISTS push_engagement_due_idx
  ON push_engagement_state(next_eligible_at)
  WHERE frequency <> 'off';

CREATE TABLE IF NOT EXISTS push_delivery_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  topic text,
  category text,
  variant text,
  devices_reached integer NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now(),
  opened_at timestamptz
);

CREATE INDEX IF NOT EXISTS push_delivery_log_user_idx
  ON push_delivery_log(clerk_user_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS push_delivery_log_sent_idx
  ON push_delivery_log(sent_at);
-- One "your comparison is waiting" reminder per comparison, ever.
CREATE UNIQUE INDEX IF NOT EXISTS push_delivery_log_reminder_unique_idx
  ON push_delivery_log(clerk_user_id, topic)
  WHERE kind = 'comparison.reminder';
