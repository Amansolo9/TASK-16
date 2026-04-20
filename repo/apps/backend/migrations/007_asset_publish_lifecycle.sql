ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS publish_status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS published_by uuid REFERENCES users(id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'assets_publish_status_check'
  ) THEN
    ALTER TABLE assets
      ADD CONSTRAINT assets_publish_status_check
      CHECK (publish_status IN ('draft', 'published', 'blocked'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_assets_owner_created ON assets(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assets_publish_status ON assets(publish_status, created_at DESC);
