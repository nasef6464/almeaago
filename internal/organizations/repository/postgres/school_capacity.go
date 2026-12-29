package postgres

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// Capacity writes use one narrow, transaction-scoped lock per school. This
// serializes the seat/class count with all new activations and contract changes;
// inactive and historical memberships never occupy a currently active seat.
func lockSchoolCapacityTx(ctx context.Context, tx pgx.Tx, schoolID string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "almeaa:school-capacity:"+strings.ToLower(schoolID))
	return err
}
func validCapacity(value string, maximum int) int {
	n, err := strconv.Atoi(value)
	if err != nil || n < 1 || n > maximum {
		return 0
	}
	return n
}

func enforceSchoolCapacityTx(ctx context.Context, tx pgx.Tx, schoolID, kind, targetID string) error {
	if err := lockSchoolCapacityTx(ctx, tx, schoolID); err != nil {
		return err
	}
	key, maximum := "maxSeats", 100000
	if kind == "class" {
		key, maximum = "maxClasses", 10000
	}
	var raw string
	if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT metadata->>$2::text FROM school_contracts WHERE school_id=$1::uuid AND jsonb_typeof(metadata->$2::text)='number'),'')`, schoolID, key).Scan(&raw); err != nil {
		return err
	}
	limit := validCapacity(raw, maximum)
	if limit == 0 {
		return nil
	} // Older contracts with no valid capacity stay unchanged.
	var occupied int
	var already bool
	var err error
	if kind == "class" {
		err = tx.QueryRow(ctx, `SELECT count(*)::int,COALESCE(bool_or(id=NULLIF($2,'')::uuid),false) FROM classes WHERE school_id=$1::uuid AND status='active'`, schoolID, targetID).Scan(&occupied, &already)
	} else {
		err = tx.QueryRow(ctx, `SELECT count(*)::int,COALESCE(bool_or(user_id=NULLIF($2,'')::uuid),false) FROM school_memberships WHERE school_id=$1::uuid AND role='student' AND status='active'`, schoolID, targetID).Scan(&occupied, &already)
	}
	if err != nil {
		return err
	}
	if !already && occupied >= limit {
		return org.ErrSchoolCapacity
	}
	return nil
}

func checkContractCapacityTx(ctx context.Context, tx pgx.Tx, schoolID string, metadata json.RawMessage) error {
	if err := lockSchoolCapacityTx(ctx, tx, schoolID); err != nil {
		return err
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(metadata, &fields); err != nil {
		return err
	}
	var seats, classes int
	if raw, ok := fields["maxSeats"]; ok {
		_ = json.Unmarshal(raw, &seats)
	}
	if raw, ok := fields["maxClasses"]; ok {
		_ = json.Unmarshal(raw, &classes)
	}
	if seats > 0 {
		var occupied int
		if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM school_memberships WHERE school_id=$1::uuid AND role='student' AND status='active'`, schoolID).Scan(&occupied); err != nil {
			return err
		}
		if occupied > seats {
			return org.ErrSchoolCapacity
		}
	}
	if classes > 0 {
		var occupied int
		if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM classes WHERE school_id=$1::uuid AND status='active'`, schoolID).Scan(&occupied); err != nil {
			return err
		}
		if occupied > classes {
			return org.ErrSchoolCapacity
		}
	}
	return nil
}
