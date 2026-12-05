BEGIN;

DROP TABLE IF EXISTS library_collection_members;
ALTER TABLE library_items DROP CONSTRAINT IF EXISTS library_items_collection_scope_key;
ALTER TABLE question_collections DROP COLUMN IF EXISTS show_library;

COMMIT;
