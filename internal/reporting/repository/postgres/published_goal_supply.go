package postgres

import (
	"context"
	"fmt"
	"time"

	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func (r *ReportRepository) PublishedGoalSupply(ctx context.Context, actorID string, asOf time.Time, offset int64, limit int) ([]reporting.PublishedGoalSupplyItem, error) {
	var allowed bool
	var items []reporting.PublishedGoalSupplyItem
	err := r.db.QueryRow(ctx, `
		WITH administrator AS (
			SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role='admin'
			WHERE u.id=$1 AND u.status='active'
		), targets AS MATERIALIZED (
			SELECT g.goal_id,g.version,g.path_id,g.published_at,
			       CASE WHEN g.require_reviewed_families THEN g.minimum_evidence END AS minimum,
			       s.subject_id,s.skill_id,s.parent_skill_id
			FROM readiness_goal_versions g
			JOIN readiness_goal_skills s USING (goal_id,version)
			WHERE EXISTS (SELECT 1 FROM administrator) AND g.published_at<=$2
			ORDER BY g.published_at DESC,g.goal_id,g.version,s.skill_id
			OFFSET $3 LIMIT $4
		)
		SELECT EXISTS (SELECT 1 FROM administrator),
		       coalesce(jsonb_agg(jsonb_build_object(
		           'goalId',t.goal_id,'version',t.version,'pathName',p.name,
		           'subjectName',sub.name,'skillId',t.skill_id,'skillName',s.name,
		           'reviewedFamilies',f.total,'minimumReviewedFamilies',t.minimum
		       ) ORDER BY t.published_at DESC,t.goal_id,t.version,t.skill_id),'[]'::jsonb)
		FROM targets t
		JOIN paths p ON p.id=t.path_id
		JOIN subjects sub ON sub.id=t.subject_id
		JOIN skills s ON s.id=t.skill_id
		CROSS JOIN LATERAL (
			SELECT count(DISTINCT family.family_id) AS total
			FROM readiness_goal_question_families family
			JOIN readiness_question_version_skills link ON (link.question_id,link.question_version)=
			    (family.question_id,family.question_version)
			WHERE (family.goal_id,family.version)=(t.goal_id,t.version)
			  AND (link.path_id,link.subject_id,link.skill_id)=(t.path_id,t.subject_id,t.skill_id)
			  AND NOT EXISTS (
			      SELECT 1 FROM readiness_question_version_skills other
			      WHERE (other.question_id,other.question_version)=(link.question_id,link.question_version)
			        AND other.skill_id<>t.skill_id AND other.skill_id IS DISTINCT FROM t.parent_skill_id
			  )
		) f
	`, actorID, asOf, offset, limit).Scan(&allowed, &items)
	if err != nil {
		return nil, fmt.Errorf("read published goal question families: %w", err)
	}
	if !allowed {
		return nil, reporting.ErrForbidden
	}
	return items, nil
}
