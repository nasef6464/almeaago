package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nasef6464/almeaago/internal/identity/domain"
	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
)

type noopOrgScopes struct{}

func (noopOrgScopes) SyncTx(context.Context, pgx.Tx, orgdomain.AdminAccountScopeCommand) error {
	return nil
}
func (noopOrgScopes) SnapshotTx(context.Context, pgx.Tx, string) (orgdomain.AdminAccountScopeSnapshot, error) {
	return orgdomain.AdminAccountScopeSnapshot{}, nil
}

type noopContentScopes struct{}

func (noopContentScopes) SyncTx(context.Context, pgx.Tx, domain.AdminTrainerScopeCommand) error {
	return nil
}
func (noopContentScopes) SnapshotTx(context.Context, pgx.Tx, string) (domain.AdminTrainerScopeSnapshot, error) {
	return domain.AdminTrainerScopeSnapshot{}, nil
}

// Regression: creating a user with an already-registered email must be
// rejected and must not silently rewrite the existing account (name,
// password, role, sessions).
func TestAdminCreateUserDuplicateEmailPostgres(t *testing.T) {
	dsn := os.Getenv("IDENTITY_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires a disposable PostgreSQL with all migrations")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback database required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	repo := NewWithContentScopes(db, noopOrgScopes{}, noopContentScopes{})

	var actor string
	if err := db.QueryRow(ctx, `INSERT INTO users(email,name,password_hash) VALUES('dup-admin-'||uuidv7()||'@test.invalid','Dup admin','unusable-fixture') RETURNING id::text`).Scan(&actor); err != nil {
		t.Fatal(err)
	}
	var email string
	if err := db.QueryRow(ctx, `SELECT 'dup-user-'||uuidv7()||'@test.invalid'`).Scan(&email); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		defer db.Close()
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		for _, stmt := range []struct {
			sql string
			arg string
		}{
			{`DELETE FROM audit_logs WHERE actor_user_id=$1::uuid`, actor},
			{`DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE lower(email)=lower($1))`, email},
			{`DELETE FROM users WHERE lower(email)=lower($1)`, email},
			{`DELETE FROM users WHERE id=$1::uuid`, actor},
		} {
			if _, err := db.Exec(cleanupCtx, stmt.sql, stmt.arg); err != nil {
				t.Errorf("cleanup %s: %v", stmt.sql, err)
			}
		}
	})

	created, err := repo.AdminUpsertUser(ctx, actor, domain.AdminUpsertUserInput{
		Name: "Original Name", Email: email, PasswordHash: "hash-original", Role: domain.RoleStudent,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.AdminUpsertUser(ctx, actor, domain.AdminUpsertUserInput{
		Name: "Hijacked Name", Email: email, PasswordHash: "hash-hijacked", Role: domain.RoleAdmin,
	}); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("duplicate email create: got %v, want ErrConflict", err)
	}
	var name, hash, role string
	if err := db.QueryRow(ctx, `SELECT u.name,u.password_hash,COALESCE((SELECT ur.role FROM user_roles ur WHERE ur.user_id=u.id ORDER BY ur.role LIMIT 1),'')
		FROM users u WHERE u.id=$1::uuid`, created.User.ID).Scan(&name, &hash, &role); err != nil {
		t.Fatal(err)
	}
	if name != "Original Name" || hash != "hash-original" || role != string(domain.RoleStudent) {
		t.Fatalf("existing account was mutated: name=%q hash=%q role=%q", name, hash, role)
	}
}
