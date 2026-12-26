BEGIN;
SET TRANSACTION ISOLATION LEVEL READ COMMITTED;

-- Starts return question payloads only after commit. Serialize with assessment
-- publication first, then learner/public attempt writes. The next snapshot
-- sees all previously committed attempts; new starts wait until pin commit.
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '30s';
LOCK TABLE assessments IN SHARE MODE;
LOCK TABLE assessment_attempts, assessment_public_attempts IN SHARE MODE;

-- Refresh only unattempted current learner-visible public platform definitions.
-- GetPublishedAccessContext defines ancestor/subject/level visibility.
-- The publication view selects an approved head or previously published revision
-- with its historical taxonomy; never select pending editorial content.
-- Private, hidden, school, historical and attempted contracts stay intact.
WITH RECURSIVE public_paths AS (
  SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active' AND COALESCE(presentation->>'isVisible','true')<>'false'
  UNION ALL SELECT child.id FROM paths child JOIN public_paths parent ON child.parent_path_id=parent.id
  WHERE child.status='active' AND COALESCE(child.presentation->>'isVisible','true')<>'false'
), public_subjects AS (
  SELECT s.id,s.path_id FROM subjects s JOIN public_paths p ON p.id=s.path_id
  LEFT JOIN levels l ON l.id=s.level_id AND l.path_id=s.path_id
  WHERE s.status='active' AND COALESCE(s.presentation->>'isVisible','true')<>'false'
    AND (s.level_id IS NULL OR (l.status='active' AND COALESCE(l.presentation->>'isVisible','true')<>'false'))
)
UPDATE assessment_version_questions aq
SET question_version=p.version
FROM assessments a
JOIN assessment_versions v ON (v.assessment_id,v.version)=(a.id,a.published_version)
JOIN public_paths path ON path.id=v.path_id
JOIN published_question_revisions p ON p.path_id=v.path_id
JOIN question_versions cur ON (cur.question_id,cur.version)=(p.id,p.version)
JOIN question_versions pinned ON pinned.question_id=p.id
WHERE aq.assessment_id=a.id AND aq.assessment_version=v.version
  AND aq.question_id=p.id AND aq.question_version=pinned.version
  AND a.owner_type='platform' AND a.school_draft_school_id IS NULL
  AND a.workflow_status='approved' AND a.is_published AND a.is_visible
  AND a.current_version=a.published_version AND v.version_status='published'
  AND v.access_type IN ('free','paid')
  AND (v.subject_id IS NULL OR EXISTS(SELECT 1 FROM public_subjects s WHERE (s.id,s.path_id)=(v.subject_id,v.path_id)))
  AND p.owner_type='platform' AND p.owner_id IS NULL
  AND (p.subject_id IS NULL OR EXISTS(SELECT 1 FROM public_subjects s WHERE (s.id,s.path_id)=(p.subject_id,p.path_id)))
  AND (COALESCE((SELECT s.subject_id FROM assessment_sections s WHERE (s.id,s.assessment_id,s.assessment_version)=(aq.section_id,aq.assessment_id,aq.assessment_version)),v.subject_id) IS NULL
    OR p.subject_id=COALESCE((SELECT s.subject_id FROM assessment_sections s WHERE (s.id,s.assessment_id,s.assessment_version)=(aq.section_id,aq.assessment_id,aq.assessment_version)),v.subject_id))
  AND p.version>aq.question_version AND pinned.options_embedded_in_image
  AND cur.question_type=pinned.question_type AND cur.source_meta ? 'writtenUpdate'
  AND NOT cur.options_embedded_in_image AND btrim(cur.text_content)<>''
  AND EXISTS(SELECT 1 FROM question_options qo WHERE (qo.question_id,qo.version,qo.option_index)=(cur.question_id,cur.version,cur.correct_option_index))
  AND NOT EXISTS(SELECT 1 FROM assessment_attempts at WHERE (at.assessment_id,at.assessment_version)=(aq.assessment_id,aq.assessment_version))
  AND NOT EXISTS(SELECT 1 FROM assessment_public_attempts at WHERE (at.assessment_id,at.assessment_version)=(aq.assessment_id,aq.assessment_version));

COMMIT;
