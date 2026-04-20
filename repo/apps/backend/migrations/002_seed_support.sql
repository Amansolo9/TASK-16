ALTER TABLE users
  ADD COLUMN IF NOT EXISTS badge_code text UNIQUE;

CREATE TABLE IF NOT EXISTS synonyms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_term text NOT NULL,
  synonym_term text NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_term, synonym_term)
);

CREATE TABLE IF NOT EXISTS dictionary_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term text NOT NULL UNIQUE,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS search_suggestions (
  query_text text PRIMARY KEY,
  use_count integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trending_keywords_daily (
  trend_date date NOT NULL,
  keyword text NOT NULL,
  score numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trend_date, keyword)
);

CREATE INDEX IF NOT EXISTS idx_classes_title ON classes(title);
CREATE INDEX IF NOT EXISTS idx_sessions_class_id ON sessions(class_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sessions_class_time ON sessions(class_id, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_registrations_user_status ON registrations(user_id, status);
CREATE INDEX IF NOT EXISTS idx_registrations_session_status ON registrations(session_id, status);
CREATE INDEX IF NOT EXISTS idx_checkin_ledger_user_checkin ON checkin_ledger(user_id, checkin_at DESC);
