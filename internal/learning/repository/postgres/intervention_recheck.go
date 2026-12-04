package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	organizations "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

const interventionRosterQuery = `
	SELECT 1 FROM classes c
	JOIN schools school ON school.id=c.school_id AND school.status='active'
	JOIN school_memberships sm ON sm.school_id=c.school_id AND sm.role='student' AND sm.status='active'
	JOIN class_memberships cm ON cm.class_id=c.id AND cm.user_id=sm.user_id AND cm.status='active'
	WHERE c.id=school_interventions.class_id AND c.school_id=school_interventions.school_id
	  AND c.status='active' AND cm.user_id=school_interventions.student_id
`

func lockActiveSchoolIntervention(ctx context.Context, tx pgx.Tx, actor identity.User, id string, expected time.Time) (learning.SchoolIntervention, error) {
	var actorActive bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE id=$1 AND status='active' FOR SHARE)`, actor.ID).Scan(&actorActive)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	if !actorActive {
		return learning.SchoolIntervention{}, learningapp.ErrForbidden
	}

	current, err := scanIntervention(tx.QueryRow(ctx, `
		SELECT `+interventionColumns+`
		FROM school_interventions
		WHERE id=$1 AND updated_at=$2 AND activated_at IS NOT NULL
		  AND status='active'
		  AND EXISTS (`+interventionRosterQuery+` FOR SHARE OF school,c,sm,cm)
		FOR UPDATE`, id, expected))
	if errors.Is(err, learning.ErrNotFound) {
		return learning.SchoolIntervention{}, learning.ErrConflict
	}
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	var allowed bool
	if actor.HasRole(identity.RoleAdmin) {
		err = tx.QueryRow(ctx, `SELECT EXISTS (
			SELECT 1 FROM user_roles WHERE user_id=$1 AND role='admin' FOR SHARE
		)`, actor.ID).Scan(&allowed)
	} else {
		allowed, err = organizations.LockLearningInterventionManager(ctx, tx, actor.ID, current.SchoolID, current.ClassID)
	}
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	if !allowed {
		return learning.SchoolIntervention{}, learningapp.ErrForbidden
	}
	return current, nil
}

func (r *Repository) CloseApprovedSchoolIntervention(ctx context.Context, actor identity.User, id string, expected time.Time) (learning.SchoolIntervention, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	defer tx.Rollback(ctx)
	current, err := lockActiveSchoolIntervention(ctx, tx, actor, id, expected)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	if !learning.CanCloseSchoolIntervention(current) {
		return learning.SchoolIntervention{}, learning.ErrConflict
	}
	closed, err := scanIntervention(tx.QueryRow(ctx, `
		UPDATE school_interventions SET status='completed',updated_at=clock_timestamp()
		WHERE id=$1 RETURNING `+interventionColumns, id))
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err := r.writeAuditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor.ID, Action: "learning.intervention.review_close", ResourceType: "school_intervention", ResourceID: id,
		Metadata: map[string]any{"outcomeMeasuredAt": current.Outcome.MeasuredAt},
	}); err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return learning.SchoolIntervention{}, err
	}
	return closed, nil
}

func (r *Repository) MeasureApprovedSchoolIntervention(ctx context.Context, actor identity.User, id string, expected time.Time) (learning.SchoolIntervention, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	defer tx.Rollback(ctx)
	current, err := lockActiveSchoolIntervention(ctx, tx, actor, id, expected)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	before, after, err := readSchoolInterventionEvidence(ctx, tx, current)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	measured, err := scanIntervention(tx.QueryRow(ctx, `
		UPDATE school_interventions
		SET baseline_evidence_count=$2,baseline_correct=$3,baseline_accuracy=$4,
		    outcome_evidence_count=$5,outcome_correct=$6,outcome_accuracy=$7,
		    outcome_measured_at=$8,updated_at=clock_timestamp()
		WHERE id=$1 RETURNING `+interventionColumns, id,
		before.EvidenceCount, before.Correct, before.Accuracy, after.EvidenceCount, after.Correct, after.Accuracy, after.MeasuredAt))
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err := r.writeAuditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor.ID, Action: "learning.intervention.measure", ResourceType: "school_intervention", ResourceID: id,
		Metadata: map[string]any{"source": "school_assessment", "baselineCount": before.EvidenceCount, "outcomeCount": after.EvidenceCount},
	}); err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return learning.SchoolIntervention{}, err
	}
	return measured, nil
}

func readSchoolInterventionEvidence(ctx context.Context, tx pgx.Tx, target learning.SchoolIntervention) (before, after learning.InterventionEvidence, err error) {
	// Select the first eligible exam exposure before dividing into windows.
	// A repeated question or an exam crossing assignment cannot supply follow-up evidence.
	err = tx.QueryRow(ctx, `
		WITH first_exposures AS (
			SELECT DISTINCT ON (me.question_id)
				me.answered,me.is_correct,window_attempt.started_at,window_result.finalized_at
			FROM mastery_evidence me
			JOIN mastery_evidence_skills mes ON mes.evidence_id=me.id
			JOIN assessments a ON a.id=me.assessment_id
			JOIN assessment_attempts window_attempt ON window_attempt.id=me.source_attempt_id
			JOIN assessment_results window_result ON window_result.attempt_id=window_attempt.id
			JOIN assessment_versions window_version
			  ON (window_version.assessment_id,window_version.version)=(me.assessment_id,me.assessment_version)
			JOIN assessment_version_questions pinned_question
			  ON (pinned_question.assessment_id,pinned_question.assessment_version,pinned_question.question_id,pinned_question.question_version)
			  = (me.assessment_id,me.assessment_version,me.question_id,me.question_version)
			WHERE me.student_id=$1 AND me.path_id=$2 AND me.subject_id=$3 AND mes.skill_id=$4
			  AND a.owner_school_id=$5 AND me.self_attempt_id IS NULL AND window_attempt.session_id IS NULL
			  AND (window_version.assessment_kind='mock' OR window_version.normal_mode='exam')
			  AND window_attempt.started_at<=window_attempt.submitted_at
			  AND window_attempt.submitted_at<=window_result.finalized_at
			  AND window_result.finalized_at<=statement_timestamp()
			  AND me.occurred_at<=statement_timestamp()`+qualifiedSchoolEvidence+`
			ORDER BY me.question_id,window_attempt.started_at,window_result.finalized_at,window_attempt.id
		)
		SELECT count(*) FILTER (WHERE answered AND finalized_at<$6),
		       count(*) FILTER (WHERE answered AND is_correct AND finalized_at<$6),
		       count(*) FILTER (WHERE answered AND started_at>=$6),
		       count(*) FILTER (WHERE answered AND is_correct AND started_at>=$6),
		       statement_timestamp()
		FROM first_exposures`, target.StudentID, target.PathID, target.SubjectID, target.SkillID,
		target.SchoolID, target.ActivatedAt).Scan(&before.EvidenceCount, &before.Correct, &after.EvidenceCount, &after.Correct, &after.MeasuredAt)
	if err != nil {
		return before, after, err
	}
	before.MeasuredAt = after.MeasuredAt
	for _, snapshot := range []*learning.InterventionEvidence{&before, &after} {
		if snapshot.EvidenceCount > 0 {
			accuracy := float64(snapshot.Correct) * 100 / float64(snapshot.EvidenceCount)
			snapshot.Accuracy = &accuracy
		}
	}
	return before, after, nil
}
