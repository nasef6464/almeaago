BEGIN;

-- Drain current writers before reading the guard and prevent new writes
-- until the transaction ends. Application writes lock assets before aliases.
LOCK TABLE assets, draft_figure_storage_aliases IN SHARE ROW EXCLUSIVE MODE;

-- Existing private release paths and aliases must remain resolvable.
-- Roll back via a runtime compatibility release rather than removing this
-- schema while any scoped figure still exists.
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM draft_figure_storage_aliases) OR EXISTS (
        SELECT 1 FROM assets WHERE object_key LIKE 'question-drafts/figures/v1/%'
    ) THEN
        RAISE EXCEPTION 'draft figures exist; keep their serving route and use a compatible rollback';
    END IF;
END $$;
CREATE UNIQUE INDEX assets_sha256_live_unique_idx
    ON assets(sha256)
    WHERE sha256 IS NOT NULL AND status IN ('pending_upload','active');
DROP TABLE draft_figure_storage_aliases;
DROP INDEX assets_sha256_legacy_live_unique_idx;

COMMIT;
