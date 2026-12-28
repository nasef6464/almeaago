package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func (r *Repository) ListAppeals(ctx context.Context, ownerID, before string, pending bool) ([]rewards.Appeal, error) {
	filter := "a.user_id=$2::uuid AND a.subject_type='user'"
	args := []any{nullUUID(before), ownerID}
	if pending {
		filter = "p.reply IS NULL"
		args = args[:1]
	}
	rows, err := r.db.Query(ctx, `
SELECT p.id::text,e.id::text,e.currency,e.signed_delta,e.entry_type,e.created_at,
       p.reason,p.created_at,COALESCE(p.reply,''),p.reviewed_at
FROM reward_entry_appeals p
JOIN reward_ledger_entries e ON e.id=p.entry_id
JOIN reward_accounts a ON a.id=e.account_id
WHERE ($1::uuid IS NULL OR p.id < $1::uuid) AND `+filter+`
ORDER BY p.id DESC LIMIT 30`, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[rewards.Appeal])
}

func (r *Repository) SubmitAppeal(ctx context.Context, actorID, entryID, reason string) error {
	return r.writeAppeal(ctx, actorID, "rewards.appeal.submit", `
INSERT INTO reward_entry_appeals(entry_id,reason)
SELECT e.id,$3 FROM reward_ledger_entries e
JOIN reward_accounts a ON a.id=e.account_id
WHERE e.id=$2::uuid AND a.subject_type='user' AND a.user_id=$1::uuid
RETURNING id::text`, entryID, reason)
}

func (r *Repository) ReplyAppeal(ctx context.Context, actorID, appealID, reply string) error {
	return r.writeAppeal(ctx, actorID, "rewards.appeal.reply", `
UPDATE reward_entry_appeals p
SET reply=$3,reviewed_by=$1::uuid,reviewed_at=now()
FROM reward_ledger_entries e JOIN reward_accounts a ON a.id=e.account_id
WHERE p.id=$2::uuid AND p.entry_id=e.id AND p.reply IS NULL AND a.user_id<>$1::uuid
RETURNING p.id::text`, appealID, reply)
}

func (r *Repository) writeAppeal(ctx context.Context, actorID, action, query, id, text string) error {
	if r.audit == nil {
		return errors.New("reward appeal audit unavailable")
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var appealID string
	if err = tx.QueryRow(ctx, query, actorID, id, text).Scan(&appealID); err != nil {
		return mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actorID, Action: action, ResourceType: "reward_appeal",
		ResourceID: appealID, Status: "success", Metadata: map[string]any{},
	}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
