CREATE TYPE team_registration_status AS ENUM ('pending_advisor', 'confirmed', 'rejected', 'cancelled');

CREATE TABLE IF NOT EXISTS team_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status team_registration_status NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, session_id)
);

CREATE TABLE IF NOT EXISTS team_advisor_bind_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_registration_id uuid NOT NULL REFERENCES team_registrations(id) ON DELETE CASCADE,
  advisor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status advisor_request_status NOT NULL DEFAULT 'pending',
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_registration_id, advisor_id)
);

CREATE INDEX IF NOT EXISTS idx_team_registrations_session_status
  ON team_registrations(session_id, status);

CREATE INDEX IF NOT EXISTS idx_team_registrations_team_status
  ON team_registrations(team_id, status);
