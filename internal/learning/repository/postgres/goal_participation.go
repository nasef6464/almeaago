package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func (r *Repository) ListGoalParticipations(ctx context.Context, studentID, goalID, version string, offset, limit int) ([]learning.GoalParticipation, string, error) {
	var allowed bool
	var revision string
	var items []learning.GoalParticipation
	err := r.db.QueryRow(ctx, `
		WITH student AS (
			SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role='student'
			WHERE u.id=$1 AND u.status='active'
		), page AS (
			SELECT m.goal_id AS "goalId",m.goal_version AS "goalVersion",g.path_id AS "pathId",
			       m.path_name AS "pathName",m.notice_version AS "noticeVersion",m.enrolled_at AS "enrolledAt"
			FROM readiness_goal_participations m JOIN student s ON s.id=m.student_id
			JOIN readiness_goal_versions g ON (g.goal_id,g.version)=(m.goal_id,m.goal_version)
			WHERE ($4='' OR (m.goal_id,m.goal_version)=(NULLIF($4,'')::uuid,$5))
			ORDER BY m.enrolled_at DESC,m.goal_id,m.goal_version
			OFFSET $2 LIMIT $3
		)
		SELECT EXISTS (SELECT 1 FROM student),
		       coalesce((SELECT revision::text FROM readiness_goal_participation_revisions WHERE student_id=$1), '00000000-0000-0000-0000-000000000000'),
		       coalesce(jsonb_agg(to_jsonb(page) ORDER BY "enrolledAt" DESC,"goalId","goalVersion"),'[]'::jsonb)
		FROM page`, studentID, offset, limit, goalID, version).Scan(&allowed, &revision, &items)
	if err != nil {
		return nil, "", err
	}
	if !allowed {
		return nil, "", learningapp.ErrForbidden
	}
	return items, revision, nil
}

func lockGoalParticipant(ctx context.Context, tx pgx.Tx, studentID string) error {
	var active bool
	err := tx.QueryRow(ctx, `
		SELECT true FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role='student'
		WHERE u.id=$1 AND u.status='active' FOR UPDATE OF u FOR SHARE OF ur`, studentID).Scan(&active)
	if errors.Is(err, pgx.ErrNoRows) {
		return learningapp.ErrForbidden
	}
	return err
}

func (r *Repository) JoinGoalParticipation(ctx context.Context, studentID, pathID, goalID, version, notice, revision string, at time.Time) error {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := verifyGoalParticipationWrite(ctx, tx, studentID, revision); err != nil {
		return err
	}
	goal, _, err := readPublishedCoverageGoal(ctx, tx, goalID, version, at)
	if errors.Is(err, ErrCoverageGoalUnavailable) || (err == nil && goal.PathID != pathID) {
		return learning.ErrNotFound
	}
	if err != nil {
		return err
	}
	visible, pathName, err := studentGoalTaxonomyScope(ctx, tx, goal)
	if err != nil {
		return err
	}
	if !visible {
		return learning.ErrNotFound
	}
	// Only a new opt-in starts an evidence window. Retries leave it intact.
	tag, err := tx.Exec(ctx, `
		INSERT INTO readiness_goal_participations(student_id,goal_id,goal_version,path_name,notice_version)
		VALUES ($1,$2,$3,$5,$4)
		ON CONFLICT (student_id,goal_id,goal_version) DO NOTHING`, studentID, goalID, version, notice, pathName)
	if err != nil {
		return err
	}
	return commitGoalParticipationWrite(ctx, tx, studentID, tag.RowsAffected() != 0)
}

func (r *Repository) WithdrawGoalParticipation(ctx context.Context, studentID, goalID, version, revision string) error {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := verifyGoalParticipationWrite(ctx, tx, studentID, revision); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, "DELETE FROM readiness_goal_participations WHERE (student_id,goal_id,goal_version)=($1,$2,$3)", studentID, goalID, version)
	if err != nil {
		return err
	}
	return commitGoalParticipationWrite(ctx, tx, studentID, tag.RowsAffected() != 0)
}

func verifyGoalParticipationWrite(ctx context.Context, tx pgx.Tx, studentID, expected string) error {
	if err := lockGoalParticipant(ctx, tx, studentID); err != nil {
		return err
	}
	var revision string
	err := tx.QueryRow(ctx, `SELECT coalesce(
		(SELECT revision::text FROM readiness_goal_participation_revisions WHERE student_id=$1),
		'00000000-0000-0000-0000-000000000000')`, studentID).Scan(&revision)
	if err != nil {
		return err
	}
	if revision != expected {
		return learningapp.ErrConflict
	}
	return nil
}

func commitGoalParticipationWrite(ctx context.Context, tx pgx.Tx, studentID string, changed bool) error {
	if changed {
		if _, err := tx.Exec(ctx, `INSERT INTO readiness_goal_participation_revisions(student_id) VALUES($1)
			ON CONFLICT(student_id) DO UPDATE SET revision=uuidv7()`, studentID); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
