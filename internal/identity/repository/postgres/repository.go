package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

type OrganizationScopeGateway interface {
	SyncTx(
		ctx context.Context,
		tx pgx.Tx,
		command domain.AdminAccountScopeCommand,
	) error
	SnapshotTx(
		ctx context.Context,
		tx pgx.Tx,
		userID string,
	) (domain.AdminAccountScopeSnapshot, error)
}

type ContentScopeGateway interface {
	SyncTx(
		ctx context.Context,
		tx pgx.Tx,
		command domain.AdminTrainerScopeCommand,
	) error
	SnapshotTx(
		ctx context.Context,
		tx pgx.Tx,
		userID string,
	) (domain.AdminTrainerScopeSnapshot, error)
}

type Repository struct {
	db            *pgxpool.Pool
	orgScopes     OrganizationScopeGateway
	contentScopes ContentScopeGateway
}

func New(db *pgxpool.Pool, scopes ...OrganizationScopeGateway) *Repository {
	var orgScopes OrganizationScopeGateway
	if len(scopes) > 0 {
		orgScopes = scopes[0]
	}
	return &Repository{
		db:        db,
		orgScopes: orgScopes,
	}
}

func NewWithContentScopes(
	db *pgxpool.Pool,
	orgScopes OrganizationScopeGateway,
	contentScopes ContentScopeGateway,
) *Repository {
	return &Repository{
		db:            db,
		orgScopes:     orgScopes,
		contentScopes: contentScopes,
	}
}

func (r *Repository) CreateUser(ctx context.Context, name, email, passwordHash string, role domain.Role) (domain.User, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var user domain.User
	err = tx.QueryRow(ctx, `
		INSERT INTO users (email, name, password_hash, status)
		VALUES ($1, $2, $3, 'active')
		RETURNING id::text, email, name, password_hash, status, avatar_url,
		          COALESCE(national_id, ''), COALESCE(phone, ''),
		          academic_stage, class_number, school_name,
		          (email_verified_at IS NOT NULL), failed_login_attempts,
		          COALESCE(login_locked_until, 'epoch'::timestamptz),
		          created_at, updated_at
	`, email, name, passwordHash).Scan(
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
	if err != nil {
		if isUniqueViolation(err) {
			return domain.User{}, domain.ErrConflict
		}
		return domain.User{}, fmt.Errorf("create user: %w", err)
	}

	if _, err := tx.Exec(ctx, `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)`, user.ID, role); err != nil {
		return domain.User{}, fmt.Errorf("create user role: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.User{}, err
	}

	user.Roles = []domain.Role{role}
	return user, nil
}

func (r *Repository) UserByEmail(ctx context.Context, email string) (domain.User, error) {
	return r.userBy(ctx, `lower(email) = lower($1)`, email)
}

func (r *Repository) UserByNationalID(ctx context.Context, nationalID string) (domain.User, error) {
	return r.userBy(ctx, `national_id = $1`, nationalID)
}

func (r *Repository) UserByPhone(ctx context.Context, phone string) (domain.User, error) {
	return r.userBy(ctx, `phone = $1`, phone)
}

func (r *Repository) UserByID(ctx context.Context, id string) (domain.User, error) {
	return r.userBy(ctx, `id = $1`, id)
}

type identityReader interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func (r *Repository) userBy(ctx context.Context, predicate string, value any) (domain.User, error) {
	return readUser(ctx, r.db, predicate, value, false)
}
func readUser(ctx context.Context, db identityReader, predicate string, value any, lock bool) (domain.User, error) {
	query := `
		SELECT id::text, COALESCE(email, ''), name, COALESCE(password_hash, ''), status, avatar_url,
		       COALESCE(national_id, ''), COALESCE(phone, ''),
		       academic_stage, class_number, school_name,
		       (email_verified_at IS NOT NULL), failed_login_attempts,
		       COALESCE(login_locked_until, 'epoch'::timestamptz),
		       created_at, updated_at
		FROM users
		WHERE ` + predicate + `
		LIMIT 1
	`

	if lock {
		query += " FOR UPDATE"
	}
	var user domain.User
	err := db.QueryRow(ctx, query, value).Scan(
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
		return domain.User{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.User{}, err
	}

	roles, err := readRoles(ctx, db, user.ID)
	if err != nil {
		return domain.User{}, err
	}
	user.Roles = roles
	return user, nil
}

func (r *Repository) roles(ctx context.Context, userID string) ([]domain.Role, error) {
	return readRoles(ctx, r.db, userID)
}
func readRoles(ctx context.Context, db identityReader, userID string) ([]domain.Role, error) {
	rows, err := db.Query(ctx, `SELECT role FROM user_roles WHERE user_id = $1 ORDER BY role`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	roles := make([]domain.Role, 0, 2)
	for rows.Next() {
		var role domain.Role
		if err := rows.Scan(&role); err != nil {
			return nil, err
		}
		roles = append(roles, role)
	}
	return roles, rows.Err()
}

func (r *Repository) RecordFailedLogin(ctx context.Context, userID, expectedPasswordHash string, threshold int, lockFor time.Duration) error {
	_, err := r.db.Exec(ctx, `
		UPDATE users
		SET failed_login_attempts = failed_login_attempts + 1,
		    last_failed_login_at = now(),
		    login_locked_until = CASE
		      WHEN failed_login_attempts + 1 >= $2
		      THEN now() + ($3 * interval '1 second')
		      ELSE login_locked_until
		    END,
		    updated_at = now()
		WHERE id = $1 AND password_hash=$4 AND status<>'disabled'
	`, userID, threshold, int(lockFor.Seconds()), expectedPasswordHash)
	return err
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
