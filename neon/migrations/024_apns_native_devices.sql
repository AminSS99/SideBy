-- Native iOS push (APNs): device tokens and Live Activity push tokens.
-- Additive and safe to re-run. Rows cascade with the user so account deletion
-- removes them. Tokens are opaque APNs identifiers, not credentials.

CREATE TABLE IF NOT EXISTS apns_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL,
  environment text NOT NULL,
  bundle_id text NOT NULL,
  locale text,
  timezone text,
  -- When false, alerts use generic text instead of the comparison query.
  show_content boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT apns_devices_environment_check CHECK (environment IN ('development', 'production'))
);

CREATE UNIQUE INDEX IF NOT EXISTS apns_devices_token_unique_idx ON apns_devices(token);
CREATE INDEX IF NOT EXISTS apns_devices_user_idx ON apns_devices(clerk_user_id);

CREATE TABLE IF NOT EXISTS apns_live_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comparison_id uuid NOT NULL,
  push_token text NOT NULL,
  environment text NOT NULL,
  last_progress integer,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT apns_live_activities_environment_check CHECK (environment IN ('development', 'production'))
);

CREATE UNIQUE INDEX IF NOT EXISTS apns_live_activities_token_unique_idx ON apns_live_activities(push_token);
CREATE INDEX IF NOT EXISTS apns_live_activities_comparison_idx
  ON apns_live_activities(comparison_id) WHERE ended_at IS NULL;
