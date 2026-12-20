-- Q1b: collections gain editable description/order and a reversible archive.
-- Archiving preserves questions, memberships, versions and attempt history;
-- the effective-membership view is the single consumer boundary that hides it.
BEGIN;

ALTER TABLE question_collections
  ADD COLUMN description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500 AND description = btrim(description)),
  ADD COLUMN sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 1000000),
  ADD COLUMN is_archived boolean NOT NULL DEFAULT false;

CREATE INDEX question_collections_scope_lifecycle_idx
  ON question_collections(path_id, subject_id, is_archived, sort_order, id);

CREATE OR REPLACE VIEW effective_question_collection_members AS
SELECT m.collection_id, m.question_id, m.path_id, m.subject_id
FROM question_collection_members m
JOIN question_collections c ON c.id = m.collection_id
WHERE NOT m.is_excluded AND NOT c.is_archived
UNION ALL
SELECT c.id, q.id, c.path_id, c.subject_id
FROM question_collections c
JOIN questions q ON (q.path_id,q.subject_id)=(c.path_id,c.subject_id)
JOIN question_versions v ON (v.question_id,v.version)=(q.id,q.current_version)
WHERE (c.rule_source<>'' OR c.rule_year IS NOT NULL)
  AND NOT c.is_archived
  AND q.owner_type='platform'
  AND (c.rule_source='' OR lower(btrim(v.source))=lower(c.rule_source))
  AND (c.rule_year IS NULL OR v.source_year=c.rule_year)
  AND NOT EXISTS (SELECT 1 FROM question_collection_members m WHERE m.collection_id=c.id AND m.question_id=q.id);

COMMIT;
