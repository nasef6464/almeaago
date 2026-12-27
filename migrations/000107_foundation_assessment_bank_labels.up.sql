BEGIN;

-- Foundation reuses the existing independent skills visibility flag.
-- Archived banks are excluded from every learner assessment-label surface; assessment rows and membership remain intact.
CREATE OR REPLACE FUNCTION assessment_bank_labels(meta jsonb, aid_path uuid, surface text)
RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'color',c.color,'subjectId',c.subject_id) ORDER BY lower(c.name),c.id),'[]'::jsonb)
 FROM question_collections c
 JOIN subjects s ON s.id=c.subject_id AND s.path_id=c.path_id
 LEFT JOIN levels l ON l.id=s.level_id
 WHERE c.path_id=aid_path AND NOT c.is_archived AND s.status='active' AND COALESCE(s.presentation->>'isVisible','true')<>'false'
 AND (s.level_id IS NULL OR (l.status='active' AND COALESCE(l.presentation->>'isVisible','true')<>'false'))
 AND CASE surface WHEN 'training' THEN c.show_practice WHEN 'tests' THEN c.show_exams WHEN 'mocks' THEN c.show_mocks WHEN 'foundation' THEN c.show_skills ELSE false END
 AND jsonb_typeof(meta->'questionBankCollectionIds')='array'
 AND (meta->'questionBankCollectionIds') ? c.id::text
$$;

COMMIT;
