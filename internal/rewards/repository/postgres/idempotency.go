package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func (r *Repository) auditTx(ctx context.Context, tx pgx.Tx, e operations.AuditEvent) error {
	if r.audit == nil {
		return nil
	}
	return r.audit.WriteTx(ctx, tx, e)
}

func computeRequestHash(parts ...any) string {
	h := sha256.New()
	for i, p := range parts {
		if i > 0 {
			_, _ = h.Write([]byte{'|'})
		}
		_, _ = fmt.Fprint(h, p)
	}
	return hex.EncodeToString(h.Sum(nil))
}

func acquireIdempotencyLockTx(ctx context.Context, tx pgx.Tx, key string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, key)
	return err
}

// ensureIdempotencyKeyTx reserves the logical key and its derived ledger aliases.
// The returned bool means the persisted legacy hash still needs verification against
// the original resource. Never accept an unverified legacy replay as a new mutation.
func ensureIdempotencyKeyTx(ctx context.Context, tx pgx.Tx, key, operation, reqHash, resourceID string) (bool, error) {
	aliases := []string{}
	switch operation {
	case "grant":
		aliases = append(aliases, key+":xp", key+":ap")
	case "reserve":
		aliases = append(aliases, key+":reserve")
	case "release":
		aliases = append(aliases, key+":release")
	}
	locks := append([]string{key}, aliases...)
	sort.Strings(locks)
	for _, lock := range locks {
		if err := acquireIdempotencyLockTx(ctx, tx, "idem:"+lock); err != nil {
			return false, err
		}
	}
	// A derived key must never be used as another operation's logical key,
	// including terminal confirmations that do not write a ledger row.
	for _, suffix := range []struct{ value, owner string }{
		{":xp", "grant"}, {":ap", "grant"}, {":reserve", "reserve"}, {":release", "release"},
	} {
		if !strings.HasSuffix(key, suffix.value) {
			continue
		}
		var occupied bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM reward_idempotency_keys WHERE idempotency_key=$1 AND operation=$2)`, strings.TrimSuffix(key, suffix.value), suffix.owner).Scan(&occupied); err != nil {
			return false, mapError(err)
		}
		if occupied {
			return false, rewards.ErrIdempotencyMismatch
		}
	}
	for _, alias := range aliases {
		var occupied bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM reward_idempotency_keys WHERE idempotency_key=$1)`, alias).Scan(&occupied); err != nil {
			return false, mapError(err)
		}
		if occupied {
			return false, rewards.ErrIdempotencyMismatch
		}
	}
	var existingOp, existingHash, existingResource string
	err := tx.QueryRow(ctx, `
SELECT operation, request_hash, resource_id
FROM reward_idempotency_keys
WHERE idempotency_key = $1
`, key).Scan(&existingOp, &existingHash, &existingResource)
	if err == nil {
		if existingOp != operation || existingResource != resourceID {
			return false, rewards.ErrIdempotencyMismatch
		}
		legacy := strings.HasPrefix(existingHash, "legacy:")
		if !legacy && existingHash != reqHash {
			return false, rewards.ErrIdempotencyMismatch
		}
		return legacy, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return false, mapError(err)
	}
	if _, err := tx.Exec(ctx, `
INSERT INTO reward_idempotency_keys(idempotency_key, operation, request_hash, resource_id)
VALUES($1, $2, $3, $4)
`, key, operation, reqHash, resourceID); err != nil {
		return false, mapError(err)
	}
	return false, nil
}

func bindVerifiedLegacyKeyTx(ctx context.Context, tx pgx.Tx, key, reqHash string) error {
	tag, err := tx.Exec(ctx, `UPDATE reward_idempotency_keys SET request_hash=$2 WHERE idempotency_key=$1 AND request_hash LIKE 'legacy:%'`, key, reqHash)
	if err != nil {
		return mapError(err)
	}
	if tag.RowsAffected() != 1 {
		return rewards.ErrIdempotencyMismatch
	}
	return nil
}
