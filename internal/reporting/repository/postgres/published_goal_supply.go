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
		WITH RECURSIVE administrator AS (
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
		), public_paths AS (
			SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active'
			  AND COALESCE(presentation->>'isVisible','true')<>'false'
			  AND EXISTS (SELECT 1 FROM targets)
			UNION ALL
			SELECT p.id FROM paths p JOIN public_paths parent ON p.parent_path_id=parent.id
			WHERE p.status='active' AND COALESCE(p.presentation->>'isVisible','true')<>'false'
		), visible_topics AS (
			SELECT topic.id,topic.path_id,topic.subject_id
			FROM foundation_topics topic
			WHERE (topic.path_id,topic.subject_id) IN (SELECT path_id,subject_id FROM targets)
			  AND topic.status='active' AND topic.is_visible
			  AND (topic.parent_topic_id IS NULL OR EXISTS (
			      SELECT 1 FROM foundation_topics parent WHERE parent.id=topic.parent_topic_id
			        AND parent.parent_topic_id IS NULL AND parent.status='active' AND parent.is_visible
			        AND (parent.path_id,parent.subject_id)=(topic.path_id,topic.subject_id)
			  ))
		)
		SELECT EXISTS (SELECT 1 FROM administrator),
		       coalesce(jsonb_agg(jsonb_build_object(
		           'goalId',t.goal_id,'version',t.version,'pathName',p.name,
		           'subjectName',sub.name,'skillId',t.skill_id,'skillName',s.name,
		           'reviewedFamilies',f.total,'minimumReviewedFamilies',t.minimum,
		           'content', CASE WHEN scope.visible THEN jsonb_build_object(
		               'status','visible','hasFoundation',c.foundation,'hasTraining',c.training
		           ) ELSE jsonb_build_object('status','hidden') END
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
		LEFT JOIN public_paths public_path ON public_path.id=t.path_id
		LEFT JOIN levels level ON (level.id,level.path_id)=(sub.level_id,t.path_id)
		CROSS JOIN LATERAL (
			SELECT public_path.id IS NOT NULL AND sub.path_id=t.path_id AND sub.status='active'
			       AND COALESCE(sub.presentation->>'isVisible','true')<>'false'
			       AND (sub.level_id IS NULL OR (level.status='active'
			            AND COALESCE(level.presentation->>'isVisible','true')<>'false')) AS visible
		) scope
		CROSS JOIN LATERAL (
			SELECT EXISTS (
				SELECT 1 FROM topic_skill_links link
				JOIN visible_topics topic ON topic.id=link.topic_id
				WHERE scope.visible AND link.skill_id=t.skill_id
				  AND (topic.path_id,topic.subject_id)=(t.path_id,t.subject_id)
				  AND (EXISTS (
				      SELECT 1 FROM topic_lessons placement JOIN lessons lesson ON lesson.id=placement.lesson_id
				      WHERE placement.topic_id=topic.id AND (lesson.path_id,lesson.subject_id)=(t.path_id,t.subject_id)
				        AND lesson.workflow_status='approved' AND lesson.is_visible
				  ) OR EXISTS (
				      SELECT 1 FROM topic_library_items placement JOIN library_items item ON item.id=placement.library_item_id
				      WHERE placement.topic_id=topic.id AND (item.path_id,item.subject_id)=(t.path_id,t.subject_id)
				        AND item.workflow_status='approved' AND item.is_visible
				  ))
			) AS foundation, EXISTS (
				SELECT 1 FROM assessment_learning_placements placement
				JOIN assessments assessment ON assessment.id=placement.assessment_id
				JOIN assessment_versions version ON (version.assessment_id,version.version)=(placement.assessment_id,placement.assessment_version)
				JOIN assessment_version_questions question ON (question.assessment_id,question.assessment_version)=(version.assessment_id,version.version)
				JOIN readiness_question_version_skills link ON (link.question_id,link.question_version)=(question.question_id,question.question_version)
				WHERE scope.visible AND placement.is_visible
				  AND (placement.path_id,placement.subject_id)=(t.path_id,t.subject_id)
				  AND (version.path_id,version.subject_id)=(t.path_id,t.subject_id)
				  AND (link.path_id,link.subject_id,link.skill_id)=(t.path_id,t.subject_id,t.skill_id)
				  AND assessment.owner_type='platform' AND assessment.workflow_status='approved'
				  AND assessment.is_published AND assessment.is_visible
				  AND version.assessment_kind='normal' AND version.normal_mode='practice'
				  AND version.version_status IN ('published','superseded') AND version.published_at<=$2
				  AND (placement.access_type IN ('free','paid','package')
				       OR (placement.access_type='inherit' AND version.access_type IN ('free','paid')))
				  AND (placement.slot='training' OR (placement.slot='foundation' AND EXISTS (
				      SELECT 1 FROM visible_topics topic
				      WHERE (topic.id,topic.path_id,topic.subject_id)=(placement.topic_id,t.path_id,t.subject_id)
				  )))
			) AS training
		) c
	`, actorID, asOf, offset, limit).Scan(&allowed, &items)
	if err != nil {
		return nil, fmt.Errorf("read published goal question families: %w", err)
	}
	if !allowed {
		return nil, reporting.ErrForbidden
	}
	return items, nil
}
