package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (r *Repository) ReserveCreation(ctx context.Context, actorID, code string) (question.CreationReservation, error) {
	var row question.CreationReservation
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return row, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockCreationCodes(ctx, tx, []string{code}); err != nil {
		return row, err
	}
	err = tx.QueryRow(ctx, `
 INSERT INTO question_creation_reservations(question_code,actor_id,expires_at)
 SELECT $1,$2::uuid,statement_timestamp()+interval '30 minutes'
 WHERE NOT EXISTS(SELECT 1 FROM questions WHERE question_code=$1)
 ON CONFLICT(question_code) DO UPDATE SET
 id=CASE WHEN question_creation_reservations.expires_at<=statement_timestamp() THEN uuidv7() ELSE question_creation_reservations.id END,
 actor_id=EXCLUDED.actor_id,
 expires_at=CASE WHEN question_creation_reservations.expires_at<=statement_timestamp() THEN EXCLUDED.expires_at ELSE question_creation_reservations.expires_at END
 WHERE (question_creation_reservations.actor_id=EXCLUDED.actor_id OR question_creation_reservations.expires_at<=statement_timestamp())
 AND NOT EXISTS(SELECT 1 FROM questions WHERE question_code=$1)
 RETURNING id::text,question_code,expires_at`, code, actorID).Scan(&row.ID, &row.QuestionCode, &row.ExpiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return row, question.ErrConflict
	}
	if err != nil {
		return row, mapError(err)
	}
	if err = tx.Commit(ctx); err != nil {
		return row, err
	}
	return row, nil
}

func lockCreationReservation(ctx context.Context, tx pgx.Tx, actorID string, c question.CreateCommand) error {
	if c.OwnerType != question.OwnerPlatform {
		return question.ErrConflict
	}
	var id string
	err := tx.QueryRow(ctx, `
 SELECT id::text FROM question_creation_reservations WHERE id=$1::uuid AND actor_id=$2::uuid
 AND question_code=$3 AND expires_at>statement_timestamp() FOR UPDATE`, c.CreationReservationID, actorID, c.QuestionCode).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return question.ErrConflict
	}
	return mapError(err)
}

// Serialize reservation and all question-code writers. Ordering by the actual
// 64-bit lock keys (not raw codes) also prevents reversed lock order between
// import batches. Hash collisions conservatively serialize unrelated codes.
func lockCreationCodes(ctx context.Context, tx pgx.Tx, codes []string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(k) FROM
 (SELECT DISTINCT hashtextextended(code, 10420261227) AS k FROM unnest($1::text[]) AS code) keys ORDER BY k`, codes)
	return err
}

func requireUnreservedCreationCodes(ctx context.Context, tx pgx.Tx, codes []string) error {
	var active bool
	err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM question_creation_reservations
 WHERE question_code=ANY($1::text[]) AND expires_at>statement_timestamp())`, codes).Scan(&active)
	if err != nil {
		return mapError(err)
	}
	if active {
		return question.ErrConflict
	}
	return nil
}
