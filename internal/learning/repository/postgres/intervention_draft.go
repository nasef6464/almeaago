package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

func (r *Repository) SaveSchoolInterventionDraft(ctx context.Context, actor string, input learning.InterventionCreate) (learning.SchoolIntervention, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	defer tx.Rollback(ctx)
	draft, err := scanIntervention(tx.QueryRow(ctx, `
		INSERT INTO school_interventions (
			school_id,class_id,student_id,path_id,subject_id,skill_id,status,assigned_by,
			follow_up_at,remediation_threshold,minimum_evidence
		) VALUES ($1,$2,$3,$4,$5,$6,'draft',$7,$8,$9,$10)
		RETURNING `+interventionColumns, input.SchoolID, input.ClassID, input.StudentID,
		input.PathID, input.SubjectID, input.SkillID, actor, input.FollowUpAt, input.RemediationThreshold, input.MinimumEvidence))
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err = r.writeAuditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor, Action: "learning.intervention.draft", ResourceType: "school_intervention", ResourceID: draft.ID,
	}); err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return learning.SchoolIntervention{}, err
	}
	return draft, nil
}

func (r *Repository) UpdateSchoolInterventionDraft(ctx context.Context, actor, id string, settings learning.InterventionDraftSettings) (learning.SchoolIntervention, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	defer tx.Rollback(ctx)
	draft, err := scanIntervention(tx.QueryRow(ctx, `
		UPDATE school_interventions
		SET follow_up_at=$3,remediation_threshold=$4,minimum_evidence=$5,updated_at=clock_timestamp()
		WHERE id=$1 AND updated_at=$2 AND status='draft'
		RETURNING `+interventionColumns, id, settings.ExpectedUpdatedAt, settings.FollowUpAt,
		settings.RemediationThreshold, settings.MinimumEvidence))
	if errors.Is(err, pgx.ErrNoRows) {
		return learning.SchoolIntervention{}, learning.ErrConflict
	}
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err := r.writeAuditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor, Action: "learning.intervention.draft.edit", ResourceType: "school_intervention", ResourceID: id,
	}); err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return learning.SchoolIntervention{}, err
	}
	return draft, nil
}

func (r *Repository) DiscardSchoolInterventionDraft(ctx context.Context, actor, id string, expected time.Time) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	tag, err := tx.Exec(ctx, `DELETE FROM school_interventions WHERE id=$1 AND updated_at=$2 AND status='draft'`, id, expected)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return learning.ErrConflict
	}
	if err := r.writeAuditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor, Action: "learning.intervention.draft.discard", ResourceType: "school_intervention", ResourceID: id,
	}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) ActivateSchoolInterventionDraft(ctx context.Context, actor, id string, expected time.Time,
	plan learning.StudyPlanWrite, items []learning.StudyPlanItemSeed,
) (learning.SchoolIntervention, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	defer tx.Rollback(ctx)
	var student string
	err = tx.QueryRow(ctx, `SELECT student_id::text FROM school_interventions
		WHERE id=$1 AND status='draft' AND updated_at=$2 FOR UPDATE`, id, expected).Scan(&student)
	if errors.Is(err, pgx.ErrNoRows) {
		return learning.SchoolIntervention{}, learning.ErrConflict
	}
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	planID, err := insertInterventionStudyPlan(ctx, tx, student, plan, items)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	active, err := scanIntervention(tx.QueryRow(ctx, `
		UPDATE school_interventions SET status='active',study_plan_id=$2,assigned_by=$3,
			activated_at=now(),updated_at=now()
		WHERE id=$1 RETURNING `+interventionColumns,
		id, planID, actor))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.ConstraintName == "school_interventions_active_student_skill_unique" {
			return learning.SchoolIntervention{}, learning.ErrConflict
		}
		return learning.SchoolIntervention{}, err
	}
	if err = r.writeAuditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actor, Action: "learning.intervention.activate", ResourceType: "school_intervention", ResourceID: id,
		Metadata: map[string]any{"studyPlanId": planID},
	}); err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return learning.SchoolIntervention{}, err
	}
	return active, nil
}
