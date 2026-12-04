package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func (r *Repository) CountIndependentGoalMeasurement(ctx context.Context, actorID string, window learning.IndependentGoalMeasurementWindow) (learning.IndependentGoalMeasurementCounts, error) {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return learning.IndependentGoalMeasurementCounts{}, err
	}
	defer tx.Rollback(ctx)

	var allowed bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role='admin'
		               WHERE u.id=$1 AND u.status='active')`, actorID).Scan(&allowed); err != nil {
		return learning.IndependentGoalMeasurementCounts{}, err
	}
	if !allowed {
		return learning.IndependentGoalMeasurementCounts{}, learningapp.ErrForbidden
	}
	goal, _, err := readPublishedCoverageGoal(ctx, tx, window.GoalID, window.Version, window.Until)
	if errors.Is(err, ErrCoverageGoalUnavailable) {
		return learning.IndependentGoalMeasurementCounts{}, learning.ErrNotFound
	}
	if err != nil {
		return learning.IndependentGoalMeasurementCounts{}, err
	}
	visible, pathName, err := studentGoalTaxonomyScope(ctx, tx, goal)
	if err != nil {
		return learning.IndependentGoalMeasurementCounts{}, err
	}
	if !visible {
		return learning.IndependentGoalMeasurementCounts{}, learning.ErrNotFound
	}

	counts := learning.IndependentGoalMeasurementCounts{PathName: pathName}
	err = tx.QueryRow(ctx, `
		WITH goal AS (
			SELECT goal_id,version,path_id,published_at,require_reviewed_families
			FROM readiness_goal_versions WHERE (goal_id,version)=($1,$2)
		), cohort AS (
			SELECT m.student_id,greatest(m.enrolled_at,$3) AS recording_from
			FROM goal
			JOIN readiness_goal_participations m ON (m.goal_id,m.goal_version)=(goal.goal_id,goal.version)
			JOIN users u ON u.id=m.student_id AND u.status='active'
			JOIN user_roles ur ON ur.user_id=m.student_id AND ur.role='student'
			WHERE m.notice_version=$5 AND m.enrolled_at>=goal.published_at AND m.enrolled_at<$4
		)
		SELECT count(*), count(*) FILTER (WHERE EXISTS (
			SELECT 1
			FROM mastery_evidence me
			JOIN mastery_evidence_skills link ON link.evidence_id=me.id
			JOIN readiness_goal_skills target ON
			     (target.goal_id,target.version,target.subject_id,target.skill_id)=
			     ($1,$2,me.subject_id,link.skill_id)
			CROSS JOIN goal
			LEFT JOIN readiness_goal_question_families family ON goal.require_reviewed_families
			  AND (family.goal_id,family.version)=(goal.goal_id,goal.version)
			  AND (family.question_id,family.question_version)=(me.question_id,me.question_version)
			`+goalMeasurementEvidenceJoins+`
			WHERE me.student_id=cohort.student_id AND me.path_id=goal.path_id
			  AND me.occurred_at>=cohort.recording_from AND me.occurred_at<$4
			  AND aa.started_at>=cohort.recording_from AND aa.started_at<=aa.submitted_at
			  AND aa.submitted_at<$4 AND aa.submitted_at<=me.occurred_at
			  AND (aa.placement_id IS NULL OR EXISTS (
			      SELECT 1 FROM assessment_learning_placements p
			      WHERE (p.id,p.assessment_id,p.assessment_version)=(aa.placement_id,aa.assessment_id,aa.assessment_version)
			        AND (p.path_id,p.subject_id)=(me.path_id,me.subject_id) AND p.slot='tests'
			  ))
			  AND (NOT goal.require_reviewed_families OR family.family_id IS NOT NULL)
			  `+goalMeasurementEvidencePredicate+`
		)) FROM cohort`, window.GoalID, window.Version, window.From, window.Until, learning.IndependentGoalPilotNotice).
		Scan(&counts.Participants, &counts.Measured)
	if err != nil {
		return learning.IndependentGoalMeasurementCounts{}, err
	}
	return counts, tx.Commit(ctx)
}
