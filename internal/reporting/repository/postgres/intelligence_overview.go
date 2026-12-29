package postgres

import (
	"context"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

// Source-separated observed exam sample, not a population/goal denominator or
// calibrated probability. Use exactly one record per student + question per
// source, earliest within window, and omit unsupported/distributed contexts.
// Suppression is applied in SQL, before returning any numeric summaries.
const intelligenceEvidenceCTE = `
WITH scope AS (
 SELECT p.id AS path_id,s.id AS subject_id FROM subjects s JOIN paths p ON p.id=s.path_id
 WHERE p.id=$1::uuid AND s.id=$2::uuid AND p.status='active' AND s.status='active'
), qualified AS (
 SELECT CASE WHEN aa.assignment_id IS NULL THEN 'platform_direct_exam' ELSE 'school_assigned_exam' END AS source,
 me.student_id,me.question_id,me.id,me.is_correct,me.occurred_at
 FROM mastery_evidence me JOIN scope sc ON (me.path_id,me.subject_id)=(sc.path_id,sc.subject_id)
 JOIN users u ON u.id=me.student_id AND u.status='active'
 JOIN assessment_attempts aa ON (aa.id,aa.student_id,aa.assessment_id,aa.assessment_version)=(me.source_attempt_id,me.student_id,me.assessment_id,me.assessment_version)
 JOIN assessment_results res ON (res.attempt_id,res.student_id,res.assessment_id,res.assessment_version)=(aa.id,aa.student_id,aa.assessment_id,aa.assessment_version)
 JOIN assessment_versions av ON (av.assessment_id,av.version)=(aa.assessment_id,aa.assessment_version)
 JOIN assessments a ON a.id=av.assessment_id
 LEFT JOIN assessment_assignments assignment ON (assignment.id,assignment.assessment_id,assignment.assessment_version)=(aa.assignment_id,aa.assessment_id,aa.assessment_version)
 WHERE NOT $5::boolean AND me.occurred_at >= $3 AND me.occurred_at <= $4 AND me.answered AND me.evidence_type='assessment' AND me.self_attempt_id IS NULL
 AND aa.status='submitted' AND aa.attempt_kind='prepared' AND aa.attempt_number=1 AND aa.submitted_at <= $4 AND res.finalized_at <= $4
 AND aa.session_id IS NULL AND aa.placement_id IS NULL
 AND av.path_id=sc.path_id AND (av.subject_id IS NULL OR av.subject_id=sc.subject_id)
 AND av.version_status IN ('published','superseded') AND av.published_at <= aa.submitted_at
 AND (av.assessment_kind='mock' OR av.normal_mode='exam')
 AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='student')
 AND ((aa.assignment_id IS NULL AND a.owner_type='platform') OR
   (assignment.school_id IS NOT NULL AND (a.owner_type <> 'school' OR a.owner_school_id=assignment.school_id)
    AND EXISTS(SELECT 1 FROM schools sch JOIN school_memberships sm ON sm.school_id=sch.id WHERE sch.id=assignment.school_id AND sch.status='active' AND sm.user_id=me.student_id AND sm.role='student' AND sm.status='active')))
), unique_evidence AS (
 SELECT DISTINCT ON (source,student_id,question_id) source,student_id,question_id,id,is_correct FROM qualified
 ORDER BY source,student_id,question_id,occurred_at,id
)`

const intelligenceOverviewSQL = intelligenceEvidenceCTE + `, totals AS (
 SELECT source,count(DISTINCT student_id)::int AS students,count(*)::int AS responses,count(*) FILTER(WHERE is_correct)::int AS correct
 FROM unique_evidence GROUP BY source
), channels(source,ord) AS (VALUES ('platform_direct_exam',1),('school_assigned_exam',2))
SELECT sc.path_id::text,sc.subject_id::text,ch.source,
 COALESCE(t.students,0)<$6 AS suppressed,
 CASE WHEN t.students >= $6 THEN t.students END,
 CASE WHEN t.students >= $6 THEN t.responses END,
 CASE WHEN t.students >= $6 THEN t.correct END,
 CASE WHEN t.students >= $6 THEN (100.0*t.correct/NULLIF(t.responses,0))::float8 END
FROM scope sc CROSS JOIN channels ch LEFT JOIN totals t ON t.source=ch.source ORDER BY ch.ord`

func (r *ReportRepository) IntelligenceOverview(ctx context.Context, q reporting.IntelligenceQuery) (reporting.IntelligenceOverview, error) {
	from := q.AsOf.AddDate(0, 0, -q.Days)
	rows, err := r.db.Query(ctx, intelligenceOverviewSQL, q.PathID, q.SubjectID, from, q.AsOf, q.SuppressLearnerMetrics, reporting.IntelligenceMinimumCohort)
	if err != nil {
		return reporting.IntelligenceOverview{}, err
	}
	defer rows.Close()
	out := reporting.IntelligenceOverview{FromAt: from, AsOf: q.AsOf, MinimumCohort: reporting.IntelligenceMinimumCohort, Sources: []reporting.IntelligenceSourceSummary{}}
	for rows.Next() {
		var item reporting.IntelligenceSourceSummary
		if err := rows.Scan(&out.PathID, &out.SubjectID, &item.Source, &item.Suppressed, &item.MeasuredStudents, &item.DistinctResponses, &item.CorrectResponses, &item.RawAccuracy); err != nil {
			return reporting.IntelligenceOverview{}, err
		}
		out.Sources = append(out.Sources, item)
	}
	if err := rows.Err(); err != nil {
		return reporting.IntelligenceOverview{}, err
	}
	if len(out.Sources) == 0 {
		return reporting.IntelligenceOverview{}, reporting.ErrNotFound
	}
	return out, nil
}
