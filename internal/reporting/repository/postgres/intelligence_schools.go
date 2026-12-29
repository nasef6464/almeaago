package postgres

import (
	"context"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

// Per-school intervention inventory. A recorded outcome is not a causal effect.
// Suppress small groups before revealing counts; suppress complementary outcome
// cells whenever either nonempty subgroup is smaller than the cohort floor.
const intelligenceSchoolsSQL = `
WITH scope AS (
 SELECT p.id AS path_id,s.id AS subject_id FROM subjects s JOIN paths p ON p.id=s.path_id
 WHERE p.id=$1::uuid AND s.id=$2::uuid AND p.status='active' AND s.status='active'
), page_schools AS (
 SELECT id,name FROM schools WHERE status='active' ORDER BY name,id LIMIT $6 OFFSET $7
), per_student AS (
 SELECT i.school_id,i.student_id,count(*)::int AS n,
 bool_or(i.outcome_measured_at IS NOT NULL AND i.outcome_measured_at<=$4) AS has_outcome
 FROM school_interventions i JOIN page_schools sch ON sch.id=i.school_id JOIN scope sc ON (i.path_id,i.subject_id)=(sc.path_id,sc.subject_id)
 JOIN users u ON u.id=i.student_id AND u.status='active'
 WHERE NOT $8::boolean AND i.created_at >= $3 AND i.created_at <= $4
 AND EXISTS(SELECT 1 FROM school_memberships sm WHERE sm.school_id=i.school_id AND sm.user_id=i.student_id AND sm.role='student' AND sm.status='active')
 GROUP BY i.school_id,i.student_id
), totals AS (
 SELECT school_id,count(*)::int AS students,sum(n)::int AS interventions,count(*) FILTER(WHERE has_outcome)::int AS measured,count(*) FILTER(WHERE NOT has_outcome)::int AS unmeasured
 FROM per_student GROUP BY school_id
)
SELECT sc.path_id::text,sc.subject_id::text,COALESCE(sch.id::text,''),COALESCE(sch.name,''),COALESCE(t.students,0)<$5,
 CASE WHEN t.students >= $5 THEN t.students END,CASE WHEN t.students >= $5 THEN t.interventions END,
 CASE WHEN t.students >= $5 AND (t.measured=0 OR t.measured >= $5) AND (t.unmeasured=0 OR t.unmeasured >= $5) THEN t.measured END,
 CASE WHEN t.students >= $5 AND (t.measured=0 OR t.measured >= $5) AND (t.unmeasured=0 OR t.unmeasured >= $5) THEN t.unmeasured END
FROM scope sc LEFT JOIN page_schools sch ON true LEFT JOIN totals t ON t.school_id=sch.id ORDER BY sch.name,sch.id`

func (r *ReportRepository) IntelligenceSchools(ctx context.Context, q reporting.IntelligenceSchoolsQuery) (reporting.IntelligenceSchoolsPage, error) {
	from := q.AsOf.AddDate(0, 0, -q.Days)
	rows, err := r.db.Query(ctx, intelligenceSchoolsSQL, q.PathID, q.SubjectID, from, q.AsOf, reporting.IntelligenceMinimumCohort, q.Limit+1, (q.Page-1)*q.Limit, q.SuppressLearnerMetrics)
	if err != nil {
		return reporting.IntelligenceSchoolsPage{}, err
	}
	defer rows.Close()
	out := reporting.IntelligenceSchoolsPage{FromAt: from, AsOf: q.AsOf, MinimumCohort: reporting.IntelligenceMinimumCohort, Page: q.Page, Limit: q.Limit, Items: []reporting.IntelligenceSchoolRow{}}
	for rows.Next() {
		var item reporting.IntelligenceSchoolRow
		if err := rows.Scan(&out.PathID, &out.SubjectID, &item.SchoolID, &item.SchoolName, &item.Suppressed, &item.InterventionStudents, &item.Interventions, &item.StudentsWithRecordedOutcome, &item.StudentsWithoutRecordedOutcome); err != nil {
			return reporting.IntelligenceSchoolsPage{}, err
		}
		if item.SchoolID != "" {
			out.Items = append(out.Items, item)
		}
	}
	if err := rows.Err(); err != nil {
		return reporting.IntelligenceSchoolsPage{}, err
	}
	if out.SubjectID == "" {
		return reporting.IntelligenceSchoolsPage{}, reporting.ErrNotFound
	}
	if len(out.Items) > q.Limit {
		out.HasMore = true
		out.Items = out.Items[:q.Limit]
	}
	return out, nil
}
