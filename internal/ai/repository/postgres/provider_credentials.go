package postgres

import (
	"context"
	"errors"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

var errAuditWriterMissing = errors.New("ai audit writer is not configured")

const providerCredentialColumns = `id::text, provider, label, key_hint, encrypted_key,
	priority, enabled, failure_count, last_error, cooldown_until,
	last_used_at, last_success_at, last_failure_at, created_at, updated_at`

func scanProviderCredential(row scanner) (ai.ProviderCredential, error) {
	var out ai.ProviderCredential
	err := row.Scan(
		&out.ID, &out.Provider, &out.Label, &out.KeyHint, &out.SecretCiphertext,
		&out.Priority, &out.Enabled, &out.FailureCount, &out.LastError,
		&out.CooldownUntil, &out.LastUsedAt, &out.LastSuccessAt, &out.LastFailureAt,
		&out.CreatedAt, &out.UpdatedAt,
	)
	if err != nil {
		return ai.ProviderCredential{}, mapError(err)
	}
	return out, nil
}

func (r *Repository) ListProviderCredentials(ctx context.Context, provider ai.Provider) ([]ai.ProviderCredential, error) {
	rows, err := r.db.Query(ctx, `
		SELECT `+providerCredentialColumns+`
		FROM ai_provider_credentials
		WHERE provider=$1
		ORDER BY priority ASC, created_at ASC, id ASC
	`, provider)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]ai.ProviderCredential, 0)
	for rows.Next() {
		item, scanErr := scanProviderCredential(rows)
		if scanErr != nil {
			return nil, scanErr
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *Repository) CreateProviderCredential(
	ctx context.Context,
	actorID string,
	provider ai.Provider,
	write ai.ProviderCredentialWrite,
) (ai.ProviderCredential, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return ai.ProviderCredential{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	claim, err := tx.Exec(ctx, `INSERT INTO ai_provider_credential_requests(id,provider,actor_id,payload_fingerprint) VALUES($1::uuid,$2,$3::uuid,$4) ON CONFLICT(id) DO NOTHING`, write.RequestID, provider, actorID, write.Fingerprint)
	if err != nil {
		return ai.ProviderCredential{}, err
	}
	if claim.RowsAffected() == 0 {
		var same bool
		err = tx.QueryRow(ctx, `SELECT provider=$2 AND actor_id=$3::uuid AND payload_fingerprint=$4 FROM ai_provider_credential_requests WHERE id=$1::uuid`, write.RequestID, provider, actorID, write.Fingerprint).Scan(&same)
		if err != nil {
			return ai.ProviderCredential{}, err
		}
		if !same {
			return ai.ProviderCredential{}, ai.ErrConflict
		}
		out, err := scanProviderCredential(tx.QueryRow(ctx, `SELECT `+providerCredentialColumns+` FROM ai_provider_credentials WHERE id=$1::uuid AND provider=$2`, write.RequestID, provider))
		if errors.Is(err, ai.ErrNotFound) {
			return ai.ProviderCredential{}, ai.ErrConflict
		}
		if err != nil {
			return ai.ProviderCredential{}, err
		}
		return out, tx.Commit(ctx)
	}
	out, err := scanProviderCredential(tx.QueryRow(ctx, `
 INSERT INTO ai_provider_credentials(id, provider,label,encrypted_key,key_hint,priority,enabled,created_by)
 VALUES($1::uuid,$2,$3,$4,$5,$6,$7,$8::uuid)
 RETURNING `+providerCredentialColumns, write.RequestID, provider, write.Label, write.Ciphertext, write.Hint, write.Priority, write.Enabled, actorID))
	if err != nil {
		return ai.ProviderCredential{}, err
	}
	if r.audit == nil {
		return ai.ProviderCredential{}, errAuditWriterMissing
	}
	if err = r.audit.WriteTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "ai.provider_credential.create",
		ResourceType: "ai_provider_credential",
		ResourceID:   out.ID,
		Metadata: map[string]any{
			"provider": string(provider), "label": out.Label, "hint": out.KeyHint,
			"priority": out.Priority, "enabled": out.Enabled,
		},
	}); err != nil {
		return ai.ProviderCredential{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return ai.ProviderCredential{}, err
	}
	return out, nil
}

func (r *Repository) UpdateProviderCredential(
	ctx context.Context,
	actorID string,
	provider ai.Provider,
	credentialID string,
	write ai.ProviderCredentialUpdate,
) (ai.ProviderCredential, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return ai.ProviderCredential{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	out, err := scanProviderCredential(tx.QueryRow(ctx, `
		UPDATE ai_provider_credentials
		SET label=$3, priority=$4, enabled=$5,
		    failure_count=CASE WHEN $6 THEN 0 ELSE failure_count END,
		    last_error=CASE WHEN $6 THEN '' ELSE last_error END,
		    cooldown_until=CASE WHEN $6 THEN NULL ELSE cooldown_until END,
		    health_generation=health_generation+CASE WHEN $6 THEN 1 ELSE 0 END,
		    updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 microsecond')
		WHERE id=$1::uuid AND provider=$2
		  AND updated_at=$7::timestamptz
		RETURNING `+providerCredentialColumns+`
	`, credentialID, provider, write.Label, write.Priority, write.Enabled, write.ResetFailures, write.ExpectedUpdatedAt))
	if errors.Is(err, ai.ErrNotFound) && write.ExpectedUpdatedAt != nil {
		var exists bool
		if checkErr := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM ai_provider_credentials WHERE id=$1::uuid AND provider=$2)`, credentialID, provider).Scan(&exists); checkErr == nil && exists {
			return ai.ProviderCredential{}, ai.ErrConflict
		}
	}
	if err != nil {
		return ai.ProviderCredential{}, err
	}
	if r.audit == nil {
		return ai.ProviderCredential{}, errAuditWriterMissing
	}
	if err = r.audit.WriteTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "ai.provider_credential.update",
		ResourceType: "ai_provider_credential",
		ResourceID:   credentialID,
		Metadata: map[string]any{
			"provider": string(provider), "label": out.Label, "priority": out.Priority,
			"enabled": out.Enabled, "resetFailures": write.ResetFailures,
		},
	}); err != nil {
		return ai.ProviderCredential{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return ai.ProviderCredential{}, err
	}
	return out, nil
}

func (r *Repository) DeleteProviderCredential(
	ctx context.Context,
	actorID string,
	provider ai.Provider,
	credentialID string,
) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var label string
	if err = tx.QueryRow(ctx, `
		DELETE FROM ai_provider_credentials
		WHERE id=$1::uuid AND provider=$2
		RETURNING label
	`, credentialID, provider).Scan(&label); err != nil {
		return mapError(err)
	}
	if r.audit == nil {
		return errAuditWriterMissing
	}
	if err = r.audit.WriteTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       "ai.provider_credential.delete",
		ResourceType: "ai_provider_credential",
		ResourceID:   credentialID,
		Metadata:     map[string]any{"provider": string(provider), "label": label},
	}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// Lease authority is tied to the database clock. Its 60s duration exceeds the
// application's 30s claim+dispatch deadline. Expiry recovers crashed workers.
func (r *Repository) ClaimProviderCredential(ctx context.Context, id string, provider ai.Provider, expected, _ time.Time) (ai.ProviderCredential, error) {
	return scanProviderCredential(r.db.QueryRow(ctx, `
		UPDATE ai_provider_credentials
		SET updated_at=GREATEST(statement_timestamp(),updated_at+interval '1 microsecond'),
		    lease_started_at=GREATEST(statement_timestamp(),updated_at+interval '1 microsecond'),
		    lease_until=clock_timestamp()+interval '60 seconds',
		    lease_health_generation=health_generation
		WHERE id=$1::uuid AND provider=$2 AND updated_at=$3 AND enabled
		  AND (cooldown_until IS NULL OR cooldown_until<=clock_timestamp())
		  AND (lease_until IS NULL OR lease_until<=clock_timestamp())
		RETURNING `+providerCredentialColumns, id, provider, expected))
}

func (r *Repository) RecordProviderCredentialSuccess(ctx context.Context, id string, now, claim time.Time) error {
	_, err := r.db.Exec(ctx, `
		UPDATE ai_provider_credentials
		SET failure_count=CASE WHEN lease_health_generation=health_generation THEN 0 ELSE failure_count END,
		    last_error=CASE WHEN lease_health_generation=health_generation THEN '' ELSE last_error END,
		    cooldown_until=CASE WHEN lease_health_generation=health_generation THEN NULL ELSE cooldown_until END,
		    last_used_at=CASE WHEN lease_health_generation=health_generation THEN $2 ELSE last_used_at END,
		    last_success_at=CASE WHEN lease_health_generation=health_generation THEN $2 ELSE last_success_at END,
		    lease_started_at=NULL,lease_until=NULL,lease_health_generation=NULL,
		    updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 microsecond')
		WHERE id=$1::uuid AND lease_started_at=$3`, id, now, claim)
	return err
}
func (r *Repository) RecordProviderCredentialFailure(ctx context.Context, id, category string, cooldownUntil *time.Time, now, claim time.Time) error {
	_, err := r.db.Exec(ctx, `
		UPDATE ai_provider_credentials
		SET failure_count=CASE WHEN lease_health_generation=health_generation THEN failure_count+1 ELSE failure_count END,
		    last_error=CASE WHEN lease_health_generation=health_generation THEN $3 ELSE last_error END,
		    cooldown_until=CASE WHEN lease_health_generation=health_generation THEN GREATEST($4::timestamptz,cooldown_until) ELSE cooldown_until END,
		    last_used_at=CASE WHEN lease_health_generation=health_generation THEN $2 ELSE last_used_at END,
		    last_failure_at=CASE WHEN lease_health_generation=health_generation THEN $2 ELSE last_failure_at END,
		    lease_started_at=NULL,lease_until=NULL,lease_health_generation=NULL,
		    updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 microsecond')
		WHERE id=$1::uuid AND lease_started_at=$5`, id, now, category, cooldownUntil, claim)
	return err
}
