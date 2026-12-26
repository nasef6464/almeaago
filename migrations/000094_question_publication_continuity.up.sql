BEGIN;

-- Editorial head and learner publication advance independently. Existing
-- approved heads are known good; never infer publication for an older pending row.
ALTER TABLE questions ADD COLUMN published_version integer;
UPDATE questions SET published_version=current_version WHERE workflow_status='approved';
ALTER TABLE questions ADD CONSTRAINT questions_published_version_order
  CHECK (published_version IS NULL OR published_version <= current_version);
ALTER TABLE questions ADD CONSTRAINT questions_published_version_fk
  FOREIGN KEY (id,published_version) REFERENCES question_versions(question_id,version)
  DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE question_version_taxonomy ADD COLUMN section_id uuid
  REFERENCES taxonomy_skill_sections(id) ON DELETE SET NULL;
ALTER TABLE question_version_taxonomy_skills ADD COLUMN relation_type text NOT NULL DEFAULT 'secondary'
  CHECK (relation_type IN ('main','sub','secondary'));

-- Current approved rows include legacy/direct fixture inserts. An editorial
-- head in any other state is never selected by this view.
CREATE VIEW published_question_revisions AS
SELECT q.id, q.question_code, q.owner_type, q.owner_id, q.updated_at,
  CASE WHEN q.workflow_status='approved' THEN q.current_version ELSE q.published_version END AS version,
  q.workflow_status='approved' AS is_current,
  CASE WHEN q.workflow_status='approved' THEN q.path_id ELSE t.path_id END AS path_id,
  CASE WHEN q.workflow_status='approved' THEN q.subject_id ELSE t.subject_id END AS subject_id,
  CASE WHEN q.workflow_status='approved' THEN q.section_id ELSE t.section_id END AS section_id
FROM questions q
LEFT JOIN question_version_taxonomy t ON (t.question_id,t.question_version)=(q.id,q.published_version)
WHERE q.workflow_status='approved'
  OR (q.workflow_status IN ('draft','pending_review','rejected') AND t.question_id IS NOT NULL
      AND q.published_version < q.current_version);

CREATE VIEW published_question_skills AS
SELECT p.id AS question_id, p.version, l.skill_id, l.relation_type
FROM published_question_revisions p JOIN question_skill_links l ON p.id=l.question_id
WHERE p.is_current
UNION ALL
SELECT p.id, p.version, l.skill_id, l.relation_type
FROM published_question_revisions p JOIN question_version_taxonomy_skills l
  ON (l.question_id,l.question_version)=(p.id,p.version)
WHERE NOT p.is_current;

-- Do not let an unpublished source/year/scope edit alter learner bank membership.
-- The editorial effective-membership view retains its existing draft semantics.
CREATE VIEW published_question_collection_members AS
SELECT m.collection_id,m.question_id,m.path_id,m.subject_id
FROM question_collection_members m JOIN question_collections c ON c.id=m.collection_id
JOIN published_question_revisions p ON (p.id,p.path_id,p.subject_id)=(m.question_id,m.path_id,m.subject_id)
WHERE NOT m.is_excluded AND NOT c.is_archived
UNION ALL
SELECT c.id,p.id,c.path_id,c.subject_id
FROM question_collections c
JOIN published_question_revisions p ON (p.path_id,p.subject_id)=(c.path_id,c.subject_id)
JOIN question_versions v ON (v.question_id,v.version)=(p.id,p.version)
WHERE (c.rule_source<>'' OR c.rule_year IS NOT NULL)
  AND NOT c.is_archived AND p.owner_type='platform'
  AND (c.rule_source='' OR lower(btrim(v.source))=lower(c.rule_source))
  AND (c.rule_year IS NULL OR v.source_year=c.rule_year)
  AND NOT EXISTS (SELECT 1 FROM question_collection_members m WHERE m.collection_id=c.id AND m.question_id=p.id);

-- An existing attempt uses its pinned source/year, not upcoming draft metadata.
CREATE FUNCTION self_quiz_question_bank_labels(item_id uuid, item_version integer, item_path uuid, item_subject uuid, surface text)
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
  FROM question_collections c
  JOIN questions q ON q.id=item_id
  JOIN question_versions v ON (v.question_id,v.version)=(q.id,item_version)
  LEFT JOIN question_collection_members m ON m.collection_id=c.id AND m.question_id=q.id
  JOIN subjects s ON (s.id,s.path_id)=(c.subject_id,c.path_id)
  LEFT JOIN levels l ON (l.id,l.path_id)=(s.level_id,s.path_id)
  WHERE c.path_id=item_path AND NOT c.is_archived
    AND (NOT m.is_excluded OR (m.question_id IS NULL AND q.owner_type='platform'
      AND (c.rule_source<>'' OR c.rule_year IS NOT NULL)
      AND (c.rule_source='' OR lower(btrim(v.source))=lower(c.rule_source))
      AND (c.rule_year IS NULL OR v.source_year=c.rule_year)))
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

COMMIT;
