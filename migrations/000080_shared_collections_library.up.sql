BEGIN;

ALTER TABLE question_collections
  ADD COLUMN IF NOT EXISTS show_library boolean NOT NULL DEFAULT false;

ALTER TABLE library_items
  DROP CONSTRAINT IF EXISTS library_items_collection_scope_key,
  ADD CONSTRAINT library_items_collection_scope_key UNIQUE (id, path_id, subject_id);

CREATE TABLE IF NOT EXISTS library_collection_members (
  collection_id uuid NOT NULL,
  library_item_id uuid NOT NULL,
  path_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, library_item_id),
  FOREIGN KEY (collection_id, path_id, subject_id)
    REFERENCES question_collections(id, path_id, subject_id) ON DELETE CASCADE,
  FOREIGN KEY (library_item_id, path_id, subject_id)
    REFERENCES library_items(id, path_id, subject_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS library_collection_members_item_idx
  ON library_collection_members(library_item_id, collection_id);

CREATE INDEX IF NOT EXISTS library_collection_members_collection_order_idx
  ON library_collection_members(collection_id, sort_order, library_item_id);

COMMIT;
