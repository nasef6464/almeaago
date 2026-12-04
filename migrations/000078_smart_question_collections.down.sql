DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM question_collections WHERE rule_source<>'' OR rule_year IS NOT NULL)
     OR EXISTS (SELECT 1 FROM question_collection_members WHERE is_excluded)
  THEN RAISE EXCEPTION 'Cannot remove bank rules or exclusions with saved data';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION attempt_question_bank_labels(item_id uuid, item_path uuid, item_subject uuid, surface text)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  WITH RECURSIVE ancestors AS (
    SELECT p.id,p.parent_path_id,p.status,p.presentation
    FROM paths p WHERE p.id=item_path
    UNION
    SELECT p.id,p.parent_path_id,p.status,p.presentation
    FROM paths p JOIN ancestors a ON a.parent_path_id=p.id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id',c.id,'name',c.name,'color',c.color,'subjectId',c.subject_id
  ) ORDER BY lower(c.name),c.id),'[]'::jsonb)
  FROM question_collection_members m
  JOIN question_collections c ON (c.id,c.path_id,c.subject_id)=(m.collection_id,m.path_id,m.subject_id)
  JOIN subjects s ON (s.id,s.path_id)=(c.subject_id,c.path_id)
  LEFT JOIN levels l ON (l.id,l.path_id)=(s.level_id,s.path_id)
  WHERE m.question_id=item_id AND c.path_id=item_path
    AND (item_subject IS NULL OR c.subject_id=item_subject)
    AND s.status='active' AND COALESCE(s.presentation->>'isVisible','true')<>'false'
    AND (s.level_id IS NULL OR (l.status='active' AND COALESCE(l.presentation->>'isVisible','true')<>'false'))
    AND EXISTS (SELECT 1 FROM ancestors WHERE parent_path_id IS NULL)
    AND NOT EXISTS (SELECT 1 FROM ancestors WHERE status<>'active' OR COALESCE(presentation->>'isVisible','true')='false')
    AND CASE surface
      WHEN 'training' THEN c.show_practice WHEN 'skills' THEN c.show_skills
      WHEN 'tests' THEN c.show_exams WHEN 'mocks' THEN c.show_mocks ELSE false
    END
$$;

DROP VIEW effective_question_collection_members;
DROP INDEX question_versions_bank_year_idx;
DROP INDEX question_versions_bank_source_idx;
DROP INDEX question_collection_rules_scope_idx;
ALTER TABLE question_collection_members DROP COLUMN is_excluded;
ALTER TABLE question_collections DROP COLUMN rule_year, DROP COLUMN rule_source;
