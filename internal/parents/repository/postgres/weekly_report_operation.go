package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	parents "github.com/nasef6464/almeaago/internal/parents/domain"
)

const weeklyReportOperationScope = "parent_weekly_report_manual"

type weeklyReportSnapshot struct {
	Bodies           []string `json:"bodies"`
	StudentsReported int      `json:"studentsReported"`
}

func weeklyReportFingerprint(parentUserID, operationID string) string {
	sum := sha256.Sum256([]byte(weeklyReportOperationScope + "|" + parentUserID + "|" + operationID))
	return hex.EncodeToString(sum[:])
}

func scanWeeklyReportOperation(row pgx.Row) (parents.WeeklyReportOperation, error) {
	var status string
	var snapshotRaw, resultRaw []byte
	if err := row.Scan(&status, &snapshotRaw, &resultRaw); err != nil {
		return parents.WeeklyReportOperation{}, err
	}
	var snapshot weeklyReportSnapshot
	if err := json.Unmarshal(snapshotRaw, &snapshot); err != nil {
		return parents.WeeklyReportOperation{}, fmt.Errorf("decode weekly report operation snapshot: %w", err)
	}
	operation := parents.WeeklyReportOperation{
		Bodies:           snapshot.Bodies,
		StudentsReported: snapshot.StudentsReported,
		Completed:        status == "completed",
	}
	if len(resultRaw) > 0 {
		if err := json.Unmarshal(resultRaw, &operation.Result); err != nil {
			return parents.WeeklyReportOperation{}, fmt.Errorf("decode weekly report operation result: %w", err)
		}
	}
	return operation, nil
}

func (r *Repository) WeeklyReportOperationByID(
	ctx context.Context,
	parentUserID string,
	operationID string,
) (parents.WeeklyReportOperation, bool, error) {
	// Retention: an expired operation is absent, never replayed. Its row is
	// purged here so report bodies cannot outlive the retention window.
	if _, err := r.db.Exec(ctx, `
		DELETE FROM idempotent_operations
		WHERE scope = $1 AND actor_id = $2::uuid AND operation_key = $3
		  AND expires_at <= now()
	`, weeklyReportOperationScope, parentUserID, operationID); err != nil {
		return parents.WeeklyReportOperation{}, false, err
	}
	operation, err := scanWeeklyReportOperation(r.db.QueryRow(ctx, `
		SELECT status, snapshot, result
		FROM idempotent_operations
		WHERE scope = $1 AND actor_id = $2::uuid AND operation_key = $3
	`, weeklyReportOperationScope, parentUserID, operationID))
	if errors.Is(err, pgx.ErrNoRows) {
		return parents.WeeklyReportOperation{}, false, nil
	}
	if err != nil {
		return parents.WeeklyReportOperation{}, false, err
	}
	return operation, true, nil
}

// ClaimWeeklyReportOperation inserts the frozen snapshot for a new intent or
// returns the existing operation unchanged. Concurrent claims of the same
// intent converge on the first snapshot; the loser's freshly computed bodies
// are discarded, never sent.
func (r *Repository) ClaimWeeklyReportOperation(
	ctx context.Context,
	parentUserID string,
	operationID string,
	bodies []string,
	studentsReported int,
) (parents.WeeklyReportOperation, error) {
	snapshot, err := json.Marshal(weeklyReportSnapshot{Bodies: bodies, StudentsReported: studentsReported})
	if err != nil {
		return parents.WeeklyReportOperation{}, err
	}
	// Bounded opportunistic retention purge (see WeeklyReportOperationByID).
	if _, err := r.db.Exec(ctx, `
		DELETE FROM idempotent_operations
		WHERE ctid IN (
			SELECT ctid FROM idempotent_operations
			WHERE scope = $1 AND expires_at <= now()
			ORDER BY expires_at
			LIMIT 200
		)
	`, weeklyReportOperationScope); err != nil {
		return parents.WeeklyReportOperation{}, err
	}
	operation, err := scanWeeklyReportOperation(r.db.QueryRow(ctx, `
		INSERT INTO idempotent_operations (
			scope, actor_id, operation_key, request_fingerprint, snapshot
		) VALUES ($1, $2::uuid, $3, $4, $5::jsonb)
		ON CONFLICT (scope, actor_id, operation_key) DO NOTHING
		RETURNING status, snapshot, result
	`, weeklyReportOperationScope, parentUserID, operationID,
		weeklyReportFingerprint(parentUserID, operationID), snapshot))
	if errors.Is(err, pgx.ErrNoRows) {
		existing, found, lookupErr := r.WeeklyReportOperationByID(ctx, parentUserID, operationID)
		if lookupErr != nil {
			return parents.WeeklyReportOperation{}, lookupErr
		}
		if !found {
			return parents.WeeklyReportOperation{}, errors.New("weekly report operation claim vanished")
		}
		return existing, nil
	}
	if err != nil {
		return parents.WeeklyReportOperation{}, err
	}
	return operation, nil
}

func (r *Repository) CompleteWeeklyReportOperation(
	ctx context.Context,
	parentUserID string,
	operationID string,
	result parents.WeeklyReportSendResult,
) error {
	encoded, err := json.Marshal(result)
	if err != nil {
		return err
	}
	tag, err := r.db.Exec(ctx, `
		UPDATE idempotent_operations
		SET status = 'completed', result = $4::jsonb,
		    snapshot = '{}'::jsonb, updated_at = now(),
		    expires_at = now() + interval '30 days'
		WHERE scope = $1 AND actor_id = $2::uuid AND operation_key = $3
		  AND status = 'in_progress'
	`, weeklyReportOperationScope, parentUserID, operationID, encoded)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		// A concurrent resume already completed the same operation with the
		// same deterministic parts; that is success, not a conflict.
		existing, found, lookupErr := r.WeeklyReportOperationByID(ctx, parentUserID, operationID)
		if lookupErr != nil {
			return lookupErr
		}
		if found && existing.Completed {
			return nil
		}
		return errors.New("weekly report operation not found for completion")
	}
	return nil
}
