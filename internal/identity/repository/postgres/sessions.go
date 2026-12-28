package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

func (r *Repository) CreateSession(ctx context.Context, userID, tokenHash, csrfHash string, expiresAt time.Time) (domain.Session, error) {
	var session domain.Session
	err := r.db.QueryRow(ctx, `
		INSERT INTO auth_sessions (user_id, token_hash, csrf_token_hash, expires_at)
		VALUES ($1, $2, $3, $4)
		RETURNING id::text, user_id::text, token_hash, csrf_token_hash, expires_at, last_seen_at
	`, userID, tokenHash, csrfHash, expiresAt).Scan(
		&session.ID,
		&session.UserID,
		&session.TokenHash,
		&session.CSRFHash,
		&session.ExpiresAt,
		&session.LastSeenAt,
	)
	return session, err
}

// CreatePasswordSession serializes verified-password issuance with password reset,
// account mutations and revocation. The expensive password verification stays outside
// the transaction; its exact hash is checked under the same user-row lock.
func (r *Repository) CreatePasswordSession(ctx context.Context, userID, expectedPasswordHash, tokenHash, csrfHash string, expiresAt time.Time) (domain.User, error) {
	if expectedPasswordHash == "" {
		return domain.User{}, domain.ErrCredentialChanged
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.User{}, err
	}
	defer tx.Rollback(ctx)
	user, err := readUser(ctx, tx, "id=$1", userID, true)
	if err != nil {
		return domain.User{}, err
	}
	if user.PasswordHash != expectedPasswordHash {
		return domain.User{}, domain.ErrCredentialChanged
	}
	if user.IsDisabled() {
		return domain.User{}, domain.ErrAccountDisabled
	}
	var now time.Time
	if err = tx.QueryRow(ctx, "SELECT clock_timestamp()").Scan(&now); err != nil {
		return domain.User{}, err
	}
	if user.IsLoginLocked(now) {
		return domain.User{}, domain.ErrLoginLocked
	}
	if err = tx.QueryRow(ctx, `UPDATE users SET failed_login_attempts=0,last_failed_login_at=NULL,login_locked_until=NULL,updated_at=now() WHERE id=$1 RETURNING updated_at`, userID).Scan(&user.UpdatedAt); err != nil {
		return domain.User{}, err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO auth_sessions(user_id,token_hash,csrf_token_hash,expires_at) VALUES($1,$2,$3,$4)`, userID, tokenHash, csrfHash, expiresAt); err != nil {
		return domain.User{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return domain.User{}, err
	}
	user.FailedLoginAttempts = 0
	user.LoginLockedUntil = time.Time{}
	return user, nil
}

func (r *Repository) SessionByTokenHash(ctx context.Context, tokenHash string) (domain.Session, domain.User, error) {
	var session domain.Session
	var user domain.User
	err := r.db.QueryRow(ctx, `
		SELECT s.id::text, s.user_id::text, s.token_hash, s.csrf_token_hash, s.expires_at, s.last_seen_at,
		       u.id::text, COALESCE(u.email, ''), u.name, COALESCE(u.password_hash, ''), u.status, u.avatar_url,
		       COALESCE(u.national_id, ''), COALESCE(u.phone, ''),
		       u.academic_stage, u.class_number, u.school_name,
		       (u.email_verified_at IS NOT NULL), u.failed_login_attempts,
		       COALESCE(u.login_locked_until, 'epoch'::timestamptz),
		       u.created_at, u.updated_at
		FROM auth_sessions s
		JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1
		  AND s.revoked_at IS NULL
		  AND s.expires_at > now()
		LIMIT 1
	`, tokenHash).Scan(
		&session.ID,
		&session.UserID,
		&session.TokenHash,
		&session.CSRFHash,
		&session.ExpiresAt,
		&session.LastSeenAt,
		&user.ID,
		&user.Email,
		&user.Name,
		&user.PasswordHash,
		&user.Status,
		&user.AvatarURL,
		&user.NationalID,
		&user.Phone,
		&user.AcademicStage,
		&user.ClassNumber,
		&user.SchoolName,
		&user.EmailVerified,
		&user.FailedLoginAttempts,
		&user.LoginLockedUntil,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Session{}, domain.User{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Session{}, domain.User{}, err
	}

	roles, err := r.roles(ctx, user.ID)
	if err != nil {
		return domain.Session{}, domain.User{}, err
	}
	user.Roles = roles

	_, _ = r.db.Exec(ctx, `UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval '5 minutes'`, session.ID)
	return session, user, nil
}

func (r *Repository) RotateSessionCSRF(ctx context.Context, sessionID, csrfHash string) error {
	_, err := r.db.Exec(
		ctx,
		`UPDATE auth_sessions SET csrf_token_hash = $2 WHERE id = $1 AND revoked_at IS NULL`,
		sessionID,
		csrfHash,
	)
	return err
}

func (r *Repository) RevokeSessionByTokenHash(ctx context.Context, tokenHash string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE auth_sessions
		SET revoked_at = COALESCE(revoked_at, now())
		WHERE token_hash = $1
	`, tokenHash)
	return err
}
