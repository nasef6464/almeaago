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

	var out ai.ProviderCredential
	err = tx.QueryRow(ctx, `
		INSERT INTO ai_provider_credentials(
			provider, label, encrypted_key, key_hint, priority, enabled, created_by
		) VALUES($1,$2,$3,$4,$5,$6,$7::uuid)
		RETURNING `+providerCredentialColumns+`
	`, provider, write.Label, write.Ciphertext, write.Hint, write.Priority, write.Enabled, actorID).Scan(
		&out.ID, &out.Provider, &out.Label, &out.KeyHint, &out.SecretCiphertext,
		&out.Priority, &out.Enabled, &out.FailureCount, &out.LastError,
		&out.CooldownUntil, &out.LastUsedAt, &out.LastSuccessAt, &out.LastFailureAt,
		&out.CreatedAt, &out.UpdatedAt,
	)
	if err != nil {
		return ai.ProviderCredential{}, mapError(err)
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
		    updated_at=now()
		WHERE id=$1::uuid AND provider=$2
		  AND ($7::timestamptz IS NULL OR updated_at=$7::timestamptz)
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

func (r *Repository) RecordProviderCredentialSuccess(ctx context.Context, id string, now time.Time) error {
	_, err := r.db.Exec(ctx, `
		UPDATE ai_provider_credentials
		SET failure_count=0, last_error='', cooldown_until=NULL,
		    last_used_at=$2, last_success_at=$2, updated_at=$2
		WHERE id=$1::uuid
	`, id, now)
	return err
}

func (r *Repository) RecordProviderCredentialFailure(
	ctx context.Context,
	id string,
	category string,
	cooldownUntil *time.Time,
	now time.Time,
) error {
	_, err := r.db.Exec(ctx, `
		UPDATE ai_provider_credentials
		SET failure_count=failure_count+1, last_error=$3,
		    cooldown_until=COALESCE($4, cooldown_until),
		    last_used_at=$2, last_failure_at=$2, updated_at=$2
		WHERE id=$1::uuid
	`, id, now, category, cooldownUntil)
	return err
}
