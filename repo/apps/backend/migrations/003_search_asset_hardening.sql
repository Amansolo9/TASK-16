CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_dictionary_terms_term_trgm
  ON dictionary_terms USING gin (term gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_search_queries_created
  ON search_queries(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_search_suggestions_updated
  ON search_suggestions(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_asset_processing_jobs_asset
  ON asset_processing_jobs(asset_id, created_at);

CREATE INDEX IF NOT EXISTS idx_asset_derivatives_asset
  ON asset_derivatives(asset_id, created_at);
