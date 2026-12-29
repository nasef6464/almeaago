package postgres

// Trainer content scopes authorize an aggregate content diagnostic, not pupil
// records or school results. This fixed recent window only includes canonical
// direct platform exam evidence; repeated items and ambiguous skill tags are
// excluded before per-person qualification and cohort suppression.
const trainerScopedSkillSampleSQL = `
WITH authorized_skills AS MATERIALIZED (
 SELECT s.id,s.name,s.parent_skill_id,sub.id AS subject_id,sub.path_id
 FROM skills s JOIN subjects sub ON sub.id=s.subject_id JOIN paths p ON p.id=sub.path_id
 WHERE s.status='active' AND sub.status='active' AND p.status='active' AND (EXISTS(SELECT 1 FROM content_trainer_path_scopes ps WHERE ps.user_id=$1::uuid AND ps.path_id=sub.path_id) OR EXISTS(SELECT 1 FROM content_trainer_subject_scopes ss WHERE ss.user_id=$1::uuid AND ss.subject_id=sub.id))
), scoped_pairs AS (SELECT DISTINCT path_id,subject_id FROM authorized_skills), evidence AS (
 SELECT DISTINCT ON (me.path_id,me.subject_id,me.student_id,me.question_id) me.id,me.path_id,me.subject_id,me.student_id,me.is_correct
 FROM mastery_evidence me JOIN scoped_pairs scope ON (me.path_id,me.subject_id)=(scope.path_id,scope.subject_id)
 JOIN users u ON u.id=me.student_id AND u.status='active'
 JOIN assessment_attempts aa ON (aa.id,aa.student_id,aa.assessment_id,aa.assessment_version)=(me.source_attempt_id,me.student_id,me.assessment_id,me.assessment_version)
 JOIN assessment_results res ON (res.attempt_id,res.student_id,res.assessment_id,res.assessment_version)=(aa.id,aa.student_id,aa.assessment_id,aa.assessment_version)
 JOIN assessment_versions av ON (av.assessment_id,av.version)=(aa.assessment_id,aa.assessment_version)
 JOIN assessments a ON a.id=av.assessment_id
 WHERE me.evidence_type='assessment' AND me.self_attempt_id IS NULL AND me.answered AND me.occurred_at>=now()-interval '90 days' AND me.occurred_at<=now()
 AND aa.status='submitted' AND aa.attempt_kind='prepared' AND aa.attempt_number=1 AND aa.submitted_at<=now() AND res.finalized_at<=now()
 AND aa.assignment_id IS NULL AND aa.session_id IS NULL AND aa.placement_id IS NULL AND a.owner_type='platform' AND a.school_draft_school_id IS NULL
 AND av.path_id=scope.path_id AND (av.subject_id IS NULL OR av.subject_id=scope.subject_id) AND av.version_status IN ('published','superseded') AND av.published_at<=aa.submitted_at AND (av.assessment_kind='mock' OR av.normal_mode='exam')
 AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='student')
 ORDER BY me.path_id,me.subject_id,me.student_id,me.question_id,me.occurred_at,me.id
), by_student AS (
 SELECT s.id,s.name,e.student_id,count(*)::int AS n,count(*) FILTER(WHERE e.is_correct)::int AS c
 FROM evidence e JOIN mastery_evidence_skills l ON l.evidence_id=e.id JOIN authorized_skills s ON s.id=l.skill_id AND s.path_id=e.path_id AND s.subject_id=e.subject_id
 WHERE NOT EXISTS(SELECT 1 FROM mastery_evidence_skills other WHERE other.evidence_id=e.id AND other.skill_id<>s.id AND other.skill_id IS DISTINCT FROM s.parent_skill_id)
 GROUP BY s.id,s.name,e.student_id HAVING count(*) >= $2
)
SELECT id::text,name,sum(n)::int,avg(100.0*c/NULLIF(n,0))::float8,count(*)::int
FROM by_student GROUP BY id,name HAVING count(*) >= $3 ORDER BY avg(100.0*c/NULLIF(n,0)) ASC,id LIMIT 12`
