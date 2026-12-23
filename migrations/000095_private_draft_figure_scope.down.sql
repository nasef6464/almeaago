BEGIN;

-- Do not delete scoped rows on rollback, including rows still needed by
-- pinned attempts. This fails safely if independently bound digests exist.
CREATE UNIQUE INDEX assets_sha256_live_unique_idx
    ON assets(sha256)
    WHERE sha256 IS NOT NULL AND status IN ('pending_upload','active');
DROP INDEX assets_sha256_legacy_live_unique_idx;

COMMIT;
