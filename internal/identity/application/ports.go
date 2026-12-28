package application

import (
	"context"
	"time"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

// The identity repository port is split by capability so a future consumer can
// depend on only the operations it uses. Repository remains the composite used
// by the existing service and keeps all current implementations compatible.

type UserStore interface {
	CreateUser(ctx context.Context, name, email, passwordHash string, role domain.Role) (domain.User, error)
	UserByEmail(ctx context.Context, email string) (domain.User, error)
	UserByNationalID(ctx context.Context, nationalID string) (domain.User, error)
	UserByPhone(ctx context.Context, phone string) (domain.User, error)
	UserByID(ctx context.Context, id string) (domain.User, error)
}

type LoginSecurityStore interface {
	RecordFailedLogin(ctx context.Context, userID, expectedPasswordHash string, threshold int, lockDuration time.Duration) error
}

type SessionStore interface {
	CreateSession(ctx context.Context, userID, tokenHash, csrfHash string, expiresAt time.Time) (domain.Session, error)
	CreatePasswordSession(ctx context.Context, userID, expectedPasswordHash, tokenHash, csrfHash string, expiresAt time.Time) (domain.User, error)
	SessionByTokenHash(ctx context.Context, tokenHash string) (domain.Session, domain.User, error)
	RotateSessionCSRF(ctx context.Context, sessionID, csrfHash string) error
	RevokeSessionByTokenHash(ctx context.Context, tokenHash string) error
}

type AccountTokenStore interface {
	IssueOneTimeToken(ctx context.Context, userID, purpose, tokenHash string, expiresAt time.Time) error
	ResetPasswordByToken(ctx context.Context, tokenHash, passwordHash string, changedAt time.Time) (domain.User, error)
	VerifyEmailByToken(ctx context.Context, tokenHash string, verifiedAt time.Time) (domain.User, error)
}

type OTPChallengeStore interface {
	CountRecentOTPChallenges(ctx context.Context, phone, channel string, since time.Time) (int, error)
	CreateOTPChallenge(ctx context.Context, phone, channel, codeHash string, expiresAt time.Time) (domain.OTPChallenge, error)
	LatestActiveOTPChallenge(ctx context.Context, phone, channel string) (domain.OTPChallenge, error)
	IncrementOTPAttempts(ctx context.Context, challengeID string) error
	ConsumeOTPChallenge(ctx context.Context, challengeID string) error
	ExpireOTPChallenge(ctx context.Context, challengeID string) error
}

type ExternalIdentityStore interface {
	ResolveWhatsAppUser(ctx context.Context, phone string, verifiedAt time.Time) (domain.User, error)
	ResolveGoogleUser(ctx context.Context, profile domain.GoogleProfile, verifiedAt time.Time) (domain.User, error)
}

type Repository interface {
	UserStore
	LoginSecurityStore
	SessionStore
	AccountTokenStore
	OTPChallengeStore
	ExternalIdentityStore
}
