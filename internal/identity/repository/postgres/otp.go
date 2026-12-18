package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

func (r *Repository) CountRecentOTPChallenges(
	ctx context.Context,
	phone string,
	channel string,
	since time.Time,
) (int, error) {
	var count int
	err := r.db.QueryRow(ctx, `
		SELECT count(*)::int
		FROM auth_otp_challenges
		WHERE phone = $1
		  AND channel = $2
		  AND created_at >= $3
	`, phone, channel, since).Scan(&count)
	return count, err
}

func (r *Repository) CreateOTPChallenge(
	ctx context.Context,
	phone string,
	channel string,
	codeHash string,
	expiresAt time.Time,
) (domain.OTPChallenge, error) {
	var challenge domain.OTPChallenge
	err := r.db.QueryRow(ctx, `
		INSERT INTO auth_otp_challenges (phone, channel, code_hash, expires_at)
		VALUES ($1, $2, $3, $4)
		RETURNING id::text, phone, channel, code_hash, expires_at, attempts, used_at, created_at
	`, phone, channel, codeHash, expiresAt).Scan(
		&challenge.ID,
		&challenge.Phone,
		&challenge.Channel,
		&challenge.CodeHash,
		&challenge.ExpiresAt,
		&challenge.Attempts,
		&challenge.UsedAt,
		&challenge.CreatedAt,
	)
	return challenge, err
}

func (r *Repository) LatestActiveOTPChallenge(
	ctx context.Context,
	phone string,
	channel string,
) (domain.OTPChallenge, error) {
	var challenge domain.OTPChallenge
	err := r.db.QueryRow(ctx, `
		SELECT id::text, phone, channel, code_hash, expires_at, attempts, used_at, created_at
		FROM auth_otp_challenges
		WHERE phone = $1
		  AND channel = $2
		  AND used_at IS NULL
		ORDER BY created_at DESC
		LIMIT 1
	`, phone, channel).Scan(
		&challenge.ID,
		&challenge.Phone,
		&challenge.Channel,
		&challenge.CodeHash,
		&challenge.ExpiresAt,
		&challenge.Attempts,
		&challenge.UsedAt,
		&challenge.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.OTPChallenge{}, domain.ErrNotFound
	}
	return challenge, err
}

func (r *Repository) IncrementOTPAttempts(ctx context.Context, challengeID string) error {
	tag, err := r.db.Exec(ctx, `
		UPDATE auth_otp_challenges
		SET attempts = attempts + 1
		WHERE id = $1
		  AND used_at IS NULL
	`, challengeID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *Repository) ConsumeOTPChallenge(ctx context.Context, challengeID string) error {
	tag, err := r.db.Exec(ctx, `
		UPDATE auth_otp_challenges
		SET used_at = now()
		WHERE id = $1
		  AND used_at IS NULL
	`, challengeID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *Repository) ExpireOTPChallenge(ctx context.Context, challengeID string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE auth_otp_challenges
		SET used_at = COALESCE(used_at, now())
		WHERE id = $1
	`, challengeID)
	return err
}
