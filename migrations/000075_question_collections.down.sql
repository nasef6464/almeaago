DROP TABLE question_collection_members;
DROP TABLE question_collections;
ALTER TABLE questions DROP CONSTRAINT questions_collection_scope_key;
ALTER TABLE subjects DROP CONSTRAINT subjects_collection_scope_key;
