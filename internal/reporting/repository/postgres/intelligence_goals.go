package postgres

import (
	"context"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

const intelligenceGoalsSQL = `
WITH scope AS (
 SELECT p.id AS path_id,s.id AS subject_id FROM subjects s JOIN paths p ON p.id=s.path_id
 WHERE p.id=$1::uuid AND s.id=$2::uuid AND p.status='active' AND s.status='active'
), goals AS MATERIALIZED (
 SELECT g.goal_id,g.version,g.policy_version,g.published_at,g.minimum_evidence,g.max_evidence_age_days,g.require_reviewed_families,
  count(k.skill_id)::int AS total_skills,count(k.skill_id) FILTER(WHERE k.subject_id=sc.subject_id)::int AS subject_skills
 FROM scope sc JOIN readiness_goal_versions g ON g.path_id=sc.path_id
 LEFT JOIN readiness_goal_skills k ON (k.goal_id,k.version)=(g.goal_id,g.version)
 GROUP BY g.goal_id,g.version,g.policy_version,g.published_at,g.minimum_evidence,g.max_evidence_age_days,g.require_reviewed_families
), active AS MATERIALIZED (
 SELECT DISTINCT plan.id,plan.student_id FROM study_plans plan JOIN scope sc ON sc.path_id=plan.path_id JOIN users u ON u.id=plan.student_id AND u.status='active'
 WHERE NOT $7::boolean AND plan.status='active' AND plan.end_date >= ($3::timestamptz AT TIME ZONE 'UTC')::date
 AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='student')
 AND (EXISTS(SELECT 1 FROM study_plan_subjects p WHERE p.plan_id=plan.id AND p.subject_id=sc.subject_id)
 OR EXISTS(SELECT 1 FROM study_plan_items i WHERE i.plan_id=plan.id AND i.subject_id=sc.subject_id))
), plans AS (
 SELECT count(DISTINCT student_id)::int AS students,count(*)::int AS plans FROM active
), minutes AS (
 SELECT COALESCE(sum(i.duration_minutes),0)::bigint AS planned_minutes FROM study_plan_items i JOIN active a ON a.id=i.plan_id JOIN scope sc ON sc.subject_id=i.subject_id
 WHERE i.scheduled_date >= ($3::timestamptz AT TIME ZONE 'UTC')::date AND i.scheduled_date < ($3::timestamptz AT TIME ZONE 'UTC')::date+30
), summary AS (
 SELECT count(*) FILTER(WHERE published_at IS NOT NULL AND published_at <= $3)::int AS published,count(*) FILTER(WHERE published_at IS NULL)::int AS draft FROM goals
)
SELECT sc.path_id::text,sc.subject_id::text,sm.published,sm.draft,pl.students<$4,
 CASE WHEN pl.students >= $4 THEN pl.students END,CASE WHEN pl.students >= $4 THEN pl.plans END,CASE WHEN pl.students >= $4 THEN mn.planned_minutes END,
 COALESCE(g.goal_id::text,''),COALESCE(g.version,''),COALESCE(g.policy_version,''),g.published_at,COALESCE(g.minimum_evidence,0),COALESCE(g.max_evidence_age_days,0),COALESCE(g.require_reviewed_families,false),COALESCE(g.total_skills,0),COALESCE(g.subject_skills,0)
FROM scope sc CROSS JOIN summary sm CROSS JOIN plans pl CROSS JOIN minutes mn LEFT JOIN LATERAL (
 SELECT * FROM goals WHERE published_at IS NULL OR published_at <= $3 ORDER BY published_at DESC NULLS LAST,goal_id,version LIMIT $5 OFFSET $6
) g ON true ORDER BY g.published_at DESC NULLS LAST,g.goal_id,g.version`

func (r *ReportRepository) IntelligenceGoals(ctx context.Context, q reporting.IntelligenceGoalsQuery) (reporting.IntelligenceGoalsPage, error) {
	rows, err := r.db.Query(ctx, intelligenceGoalsSQL, q.PathID, q.SubjectID, q.AsOf, reporting.IntelligenceMinimumCohort, q.Limit+1, (q.Page-1)*q.Limit, q.SuppressLearnerMetrics)
	if err != nil {
		return reporting.IntelligenceGoalsPage{}, err
	}
	defer rows.Close()
	out := reporting.IntelligenceGoalsPage{AsOf: q.AsOf, Page: q.Page, Limit: q.Limit, MinimumCohort: reporting.IntelligenceMinimumCohort, Items: []reporting.IntelligenceGoalRow{}}
	for rows.Next() {
		var item reporting.IntelligenceGoalRow
		if err := rows.Scan(&out.PathID, &out.SubjectID, &out.PublishedVersions, &out.DraftVersions, &out.PlansSuppressed, &out.ActivePlanStudents, &out.ActivePlans, &out.UpcomingMinutes, &item.GoalID, &item.Version, &item.PolicyVersion, &item.PublishedAt, &item.MinimumEvidence, &item.MaxEvidenceAgeDays, &item.RequiresReviewedFamilies, &item.TotalTargetSkills, &item.SubjectTargetSkills); err != nil {
			return reporting.IntelligenceGoalsPage{}, err
		}
		if item.GoalID != "" {
			out.Items = append(out.Items, item)
		}
	}
	if err := rows.Err(); err != nil {
		return reporting.IntelligenceGoalsPage{}, err
	}
	if out.SubjectID == "" {
		return reporting.IntelligenceGoalsPage{}, reporting.ErrNotFound
	}
	if len(out.Items) > q.Limit {
		out.HasMore = true
		out.Items = out.Items[:q.Limit]
	}
	return out, nil
}
