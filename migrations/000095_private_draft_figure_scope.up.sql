BEGIN;

-- Legacy live assets retain global checksum dedup. A draft figure instead
-- has a unique immutable object key for its question, revision and SHA-256.
-- This permits exact bytes to be independently bound without forging a digest
-- or allowing release of one revision to release another's asset identity.
CREATE UNIQUE INDEX assets_sha256_legacy_live_unique_idx
    ON assets(sha256)
    WHERE sha256 IS NOT NULL
      AND status IN ('pending_upload','active')
      AND object_key NOT LIKE 'question-drafts/figures/v1/%';
DROP INDEX assets_sha256_live_unique_idx;

-- A correction may give verified bytes a new logical release identity. It
-- references the original backing asset so pinned readers never lose the bytes.
CREATE TABLE draft_figure_storage_aliases (
    asset_id uuid PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    source_asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
    CHECK (asset_id <> source_asset_id)
);
CREATE INDEX draft_figure_storage_aliases_source_idx ON draft_figure_storage_aliases(source_asset_id);

COMMIT;
