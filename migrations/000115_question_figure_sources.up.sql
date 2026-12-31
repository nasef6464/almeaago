BEGIN;
CREATE TABLE question_figure_sources (
    asset_id uuid PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    source_json bytea NOT NULL CHECK (octet_length(source_json) BETWEEN 2 AND 4000000),
    created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
