package postgres

import (
	"context"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

// Only a single unambiguous target skill and its optional parent are accepted;
// parent + child is attributed to the child, never counted twice. Compute each
// student's observed accuracy first, then equal-weight across qualified students.
const intelligenceSkillsSQL = intelligenceEvidenceCTE + `, target_skills AS (
 SELECT s.id,s.name,s.kind,s.parent_skill_id,s.sort_order FROM skills s JOIN scope sc ON s.subject_id=sc.subject_id WHERE s.status='active'
), attributed AS (
 SELECT e.student_id,e.is_correct,s.id AS skill_id FROM unique_evidence e
 JOIN mastery_evidence_skills link ON link.evidence_id=e.id JOIN target_skills s ON s.id=link.skill_id
 WHERE e.source=$7 AND NOT EXISTS (
  SELECT 1 FROM mastery_evidence_skills other WHERE other.evidence_id=e.id AND other.skill_id<>s.id AND other.skill_id IS DISTINCT FROM s.parent_skill_id
 )
), by_student AS (
 SELECT skill_id,student_id,count(*)::int AS n,count(*) FILTER(WHERE is_correct)::int AS c FROM attributed GROUP BY skill_id,student_id HAVING count(*) >= $8
), by_skill AS (
 SELECT skill_id,count(*)::int AS qualified,sum(n)::int AS responses,avg(100.0*c/NULLIF(n,0))::float8 AS mean FROM by_student GROUP BY skill_id
), masked AS (
 SELECT s.id,s.name,s.kind,s.sort_order,COALESCE(b.qualified,0)<$6 AS suppressed,
 CASE WHEN b.qualified >= $6 THEN b.qualified END AS qualified,
 CASE WHEN b.qualified >= $6 THEN b.responses END AS responses,
 CASE WHEN b.qualified >= $6 THEN b.mean END AS mean
 FROM target_skills s LEFT JOIN by_skill b ON b.skill_id=s.id
)
SELECT sc.path_id::text,sc.subject_id::text,COALESCE(m.id::text,''),COALESCE(m.name,''),COALESCE(m.kind,''),COALESCE(m.suppressed,true),m.qualified,m.responses,m.mean
FROM scope sc LEFT JOIN LATERAL (
 SELECT * FROM masked ORDER BY suppressed ASC,mean ASC NULLS LAST,sort_order ASC,id ASC LIMIT $9 OFFSET $10
) m ON true ORDER BY m.suppressed ASC,m.mean ASC NULLS LAST,m.sort_order ASC,m.id ASC`

func (r *ReportRepository) IntelligenceSkills(ctx context.Context, q reporting.IntelligenceSkillsQuery) (reporting.IntelligenceSkillsPage, error) {
	from := q.AsOf.AddDate(0, 0, -q.Days)
	rows, err := r.db.Query(ctx, intelligenceSkillsSQL, q.PathID, q.SubjectID, from, q.AsOf, q.SuppressLearnerMetrics, reporting.IntelligenceMinimumCohort, q.Source, reporting.EvidenceMinimumAnswers, q.Limit+1, (q.Page-1)*q.Limit)
	if err != nil {
		return reporting.IntelligenceSkillsPage{}, err
	}
	defer rows.Close()
	out := reporting.IntelligenceSkillsPage{Source: q.Source, FromAt: from, AsOf: q.AsOf, MinimumCohort: reporting.IntelligenceMinimumCohort, MinimumAnswers: reporting.EvidenceMinimumAnswers, Page: q.Page, Limit: q.Limit, Items: []reporting.IntelligenceSkillRow{}}
	for rows.Next() {
		var item reporting.IntelligenceSkillRow
		if err := rows.Scan(&out.PathID, &out.SubjectID, &item.SkillID, &item.Name, &item.Kind, &item.Suppressed, &item.QualifiedStudents, &item.UniqueResponses, &item.MeanObservedAccuracy); err != nil {
			return reporting.IntelligenceSkillsPage{}, err
		}
		if item.SkillID != "" {
			out.Items = append(out.Items, item)
		}
	}
	if err := rows.Err(); err != nil {
		return reporting.IntelligenceSkillsPage{}, err
	}
	if out.SubjectID == "" {
		return reporting.IntelligenceSkillsPage{}, reporting.ErrNotFound
	}
	if len(out.Items) > q.Limit {
		out.HasMore = true
		out.Items = out.Items[:q.Limit]
	}
	return out, nil
}
