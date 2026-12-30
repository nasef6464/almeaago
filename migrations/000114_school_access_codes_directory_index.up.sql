BEGIN;
-- School-scoped code pages are ordered by most recent update. Exclude
-- individually issued codes (NULL school) from the school directory index.
CREATE INDEX commerce_access_codes_school_updated_idx
  ON commerce_access_codes(school_id, updated_at DESC, id DESC)
  WHERE school_id IS NOT NULL;
COMMIT;
