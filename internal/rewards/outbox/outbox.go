package outbox

import (
	"context"
	"encoding/json"

	"github.com/jackc/pgx/v5"
)

type Event struct {
	EventID     string
	EventType   string
	SubjectType string
	SubjectID   string
	RuleCode    string
	Payload     any
}

func EnqueueTx(ctx context.Context, tx pgx.Tx, ev Event) error {
	raw, err := json.Marshal(ev.Payload)
	if err != nil {
		return err
	}
	if ev.SubjectType == "" {
		ev.SubjectType = "student"
	}
	_, err = tx.Exec(ctx, `
INSERT INTO reward_event_outbox(event_id, event_type, subject_type, subject_id, rule_code, payload)
VALUES($1, $2, $3, $4::uuid, $5, $6::jsonb)
ON CONFLICT (event_id) DO NOTHING
`, ev.EventID, ev.EventType, ev.SubjectType, ev.SubjectID, ev.RuleCode, raw)
	return err
}
