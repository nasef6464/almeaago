BEGIN;

CREATE OR REPLACE VIEW effective_question_collection_members AS
SELECT collection_id,question_id,path_id,subject_id
FROM question_collection_members WHERE NOT is_excluded
UNION ALL
SELECT c.id,q.id,c.path_id,c.subject_id
FROM question_collections c
JOIN questions q ON (q.path_id,q.subject_id)=(c.path_id,c.subject_id)
JOIN question_versions v ON (v.question_id,v.version)=(q.id,q.current_version)
WHERE (c.rule_source<>'' OR c.rule_year IS NOT NULL)
  AND q.owner_type='platform'
  AND (c.rule_source='' OR lower(btrim(v.source))=lower(c.rule_source))
  AND (c.rule_year IS NULL OR v.source_year=c.rule_year)
  AND NOT EXISTS (SELECT 1 FROM question_collection_members m WHERE m.collection_id=c.id AND m.question_id=q.id);

DROP INDEX IF EXISTS question_collections_scope_lifecycle_idx;

ALTER TABLE question_collections
  DROP COLUMN IF EXISTS is_archived,
  DROP COLUMN IF EXISTS sort_order,
  DROP COLUMN IF EXISTS description;

COMMIT;
