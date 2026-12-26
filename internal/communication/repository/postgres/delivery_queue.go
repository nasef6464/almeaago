package postgres

import "context"

// ReleaseClaims makes unstarted claimed deliveries immediately eligible again
// without touching already-delivered or permanently failed rows.
func (r *Repository) ReleaseClaims(ctx context.Context, ids []string) error {
	if len(ids) == 0 {
		return nil
	}
	_, err := r.db.Exec(ctx, `
		UPDATE notification_deliveries
		SET next_attempt_at=now(), updated_at=now()
		WHERE id = ANY($1::uuid[])
		  AND channel IN ('email','whatsapp')
		  AND status='retrying'
		  AND sent_at IS NULL
	`, ids)
	return err
}
