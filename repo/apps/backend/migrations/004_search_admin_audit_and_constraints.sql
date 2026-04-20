ALTER TABLE synonyms
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE dictionary_terms
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS uq_synonyms_pair_lower
  ON synonyms (lower(source_term), lower(synonym_term));

CREATE UNIQUE INDEX IF NOT EXISTS uq_dictionary_term_lower
  ON dictionary_terms (lower(term));
