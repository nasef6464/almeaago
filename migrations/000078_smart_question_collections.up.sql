ALTER TABLE question_collections
  ADD COLUMN rule_source text NOT NULL DEFAULT '' CHECK (char_length(rule_source)<=160 AND rule_source=btrim(rule_source)),
  ADD COLUMN rule_year integer CHECK (rule_year BETWEEN 1900 AND 2200);
ALTER TABLE question_collection_members ADD COLUMN is_excluded boolean NOT NULL DEFAULT false;

-- The same membership relation is used by staff filters, assessment sourcing,
-- student candidate selection and badges. Existing explicit members are kept.
CREATE VIEW effective_question_collection_members AS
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

-- Index the rule side by scope, and the question side by source metadata.
CREATE INDEX question_collection_rules_scope_idx ON question_collections(path_id,subject_id,id)
  WHERE rule_source<>'' OR rule_year IS NOT NULL;
CREATE INDEX question_versions_bank_source_idx ON question_versions(lower(btrim(source)),source_year,question_id,version)
  WHERE source IS NOT NULL;
CREATE INDEX question_versions_bank_year_idx ON question_versions(source_year,question_id,version)
  WHERE source_year IS NOT NULL;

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
  FROM effective_question_collection_members m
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
