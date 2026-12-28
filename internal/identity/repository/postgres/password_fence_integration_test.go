package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	contentrepo "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	app "github.com/nasef6464/almeaago/internal/identity/application"
	id "github.com/nasef6464/almeaago/internal/identity/domain"
	repo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	opsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	orgrepo "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

// Barrier at the persistence boundary after the service verified the old hash.
type pausedPasswordRepo struct {
	*repo.Repository
	entered, release chan struct{}
}

func (r *pausedPasswordRepo) pause(ctx context.Context) error {
	close(r.entered)
	select {
	case <-r.release:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
func (r *pausedPasswordRepo) CreatePasswordSession(ctx context.Context, user, expected, token, csrf string, expires time.Time) (id.User, error) {
	if err := r.pause(ctx); err != nil {
		return id.User{}, err
	}
	return r.Repository.CreatePasswordSession(ctx, user, expected, token, csrf, expires)
}
func (r *pausedPasswordRepo) ChangeOwnPassword(ctx context.Context, user, expected, hash, session string, at time.Time) error {
	if err := r.pause(ctx); err != nil {
		return err
	}
	return r.Repository.ChangeOwnPassword(ctx, user, expected, hash, session, at)
}

func (r *pausedPasswordRepo) RecordFailedLogin(ctx context.Context, user, expected string, threshold int, lock time.Duration) error {
	if err := r.pause(ctx); err != nil {
		return err
	}
	return r.Repository.RecordFailedLogin(ctx, user, expected, threshold, lock)
}

func TestPasswordCredentialRevocationFencePostgres(t *testing.T) {
	dsn := os.Getenv("IDENTITY_FENCE_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	u, e := url.Parse(dsn)
	if e != nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost") {
		t.Fatal("requires loopback PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	root, e := pgxpool.New(ctx, dsn)
	if e != nil {
		t.Fatal(e)
	}
	defer root.Close()
	schema := pgx.Identifier{fmt.Sprintf("identity_fence_%d", time.Now().UnixNano())}.Sanitize()
	if _, e = root.Exec(ctx, "CREATE SCHEMA "+schema); e != nil {
		t.Fatal(e)
	}
	defer root.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	cfg, e := pgxpool.ParseConfig(dsn)
	if e != nil {
		t.Fatal(e)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, e := pgxpool.NewWithConfig(ctx, cfg)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	db2, e := pgxpool.NewWithConfig(ctx, cfg.Copy())
	if e != nil {
		t.Fatal(e)
	}
	defer db2.Close()
	files, e := filepath.Glob("../../../../migrations/*.up.sql")
	if e != nil {
		t.Fatal(e)
	}
	for _, f := range files {
		sql, e := os.ReadFile(f)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(sql)); e != nil {
			t.Fatalf("%s: %v", f, e)
		}
	}
	first, second := repo.New(db), repo.New(db2)
	ordinary := app.NewService(second)
	const old = "OldPassword123!"
	const fresh = "FreshPassword456!"
	const next = "NextPassword789!"
	oldHash, e := security.HashPassword(old)
	if e != nil {
		t.Fatal(e)
	}
	freshHash, e := security.HashPassword(fresh)
	if e != nil {
		t.Fatal(e)
	}
	makeUser := func(t *testing.T, seq int) id.User {
		t.Helper()
		user, e := first.CreateUser(ctx, "Synthetic", fmt.Sprintf("fence-%d@example.invalid", seq), oldHash, id.RoleStudent)
		if e != nil {
			t.Fatal(e)
		}
		user.NationalID = fmt.Sprintf("1%09d", seq)
		user.Phone = fmt.Sprintf("96650%07d", seq)
		if _, e = db.Exec(ctx, "UPDATE users SET national_id=$2,phone=$3 WHERE id=$1", user.ID, user.NationalID, user.Phone); e != nil {
			t.Fatal(e)
		}
		return user
	}
	reset := func(t *testing.T, user id.User) {
		t.Helper()
		token, e := security.NewOpaqueToken(32)
		if e != nil {
			t.Fatal(e)
		}
		hash := security.DigestToken(token)
		if e = second.IssueOneTimeToken(ctx, user.ID, "password_reset", hash, time.Now().Add(time.Hour)); e != nil {
			t.Fatal(e)
		}
		if _, e = second.ResetPasswordByToken(ctx, hash, freshHash, time.Now()); e != nil {
			t.Fatal(e)
		}
	}
	wait := func(t *testing.T, r *pausedPasswordRepo) {
		t.Helper()
		select {
		case <-r.entered:
		case <-time.After(5 * time.Second):
			t.Fatal("verified operation did not reach barrier")
		}
	}
	checkCount := func(t *testing.T, user string, want int) {
		t.Helper()
		var got int
		if e = db.QueryRow(ctx, "SELECT count(*) FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL", user).Scan(&got); e != nil || got != want {
			t.Errorf("active sessions=%d want %d err=%v", got, want, e)
		}
	}
	for i, kind := range []string{"email", "national", "phone"} {
		t.Run("reset_fences_verified_"+kind, func(t *testing.T) {
			user := makeUser(t, i+1)
			paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
			svc := app.NewService(paused)
			type result struct {
				out app.AuthResult
				err error
			}
			done := make(chan result, 1)
			go func() {
				var out app.AuthResult
				var err error
				switch kind {
				case "email":
					out, err = svc.Login(ctx, user.Email, old)
				case "national":
					out, err = svc.LoginNationalID(ctx, user.NationalID, old)
				case "phone":
					out, err = svc.LoginPhonePassword(ctx, user.Phone, old)
				}
				done <- result{out, err}
			}()
			wait(t, paused)
			reset(t, user)
			close(paused.release)
			got := <-done
			if !errors.Is(got.err, app.ErrInvalidCredentials) || got.out.SessionToken != "" {
				t.Errorf("stale verified credential issued session: err=%v tokenPresent=%v", got.err, got.out.SessionToken != "")
			}
			checkCount(t, user.ID, 0)
			if got.out.SessionToken != "" {
				if _, e := ordinary.Authenticate(ctx, got.out.SessionToken); e == nil {
					t.Error("stale session authenticated")
				}
			}
			good, e := ordinary.Login(ctx, user.Email, fresh)
			if e != nil {
				t.Fatal(e)
			}
			if _, e = ordinary.Authenticate(ctx, good.SessionToken); e != nil {
				t.Fatal(e)
			}
		})
	}
	t.Run("reset_fences_stale_self_change", func(t *testing.T) {
		user := makeUser(t, 10)
		login, e := ordinary.Login(ctx, user.Email, old)
		if e != nil {
			t.Fatal(e)
		}
		auth, e := ordinary.Authenticate(ctx, login.SessionToken)
		if e != nil {
			t.Fatal(e)
		}
		paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
		svc := app.NewAccountService(paused)
		done := make(chan error, 1)
		go func() { done <- svc.ChangePassword(ctx, auth, old, next) }()
		wait(t, paused)
		reset(t, user)
		close(paused.release)
		e = <-done
		if e == nil {
			t.Error("stale password change succeeded after reset")
		}
		actual, e := second.UserByID(ctx, user.ID)
		if e != nil {
			t.Fatal(e)
		}
		if !security.VerifyPassword(actual.PasswordHash, fresh) || security.VerifyPassword(actual.PasswordHash, next) {
			t.Error("stale password change overwrote new credential")
		}
		if _, e = ordinary.Authenticate(ctx, login.SessionToken); !errors.Is(e, app.ErrUnauthenticated) {
			t.Errorf("old session err=%v", e)
		}
		checkCount(t, user.ID, 0)
	})
	t.Run("stale_failed_attempt_and_genuine_lock_threshold", func(t *testing.T) {
		user := makeUser(t, 11)
		paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
		done := make(chan error, 1)
		go func() { _, e := app.NewService(paused).Login(ctx, user.Email, "WrongPassword123!"); done <- e }()
		wait(t, paused)
		reset(t, user)
		close(paused.release)
		if e := <-done; !errors.Is(e, app.ErrInvalidCredentials) {
			t.Errorf("wrong password error=%v", e)
		}
		actual, e := second.UserByID(ctx, user.ID)
		if e != nil {
			t.Fatal(e)
		}
		if actual.FailedLoginAttempts != 0 || actual.IsLoginLocked(time.Now()) {
			t.Error("stale failure mutated reset credential lock")
		}
		for i := 0; i < 5; i++ {
			if _, e = ordinary.Login(ctx, user.Email, "WrongPassword123!"); !errors.Is(e, app.ErrInvalidCredentials) {
				t.Fatalf("genuine failure %d err=%v", i, e)
			}
		}
		actual, e = second.UserByID(ctx, user.ID)
		if e != nil || actual.FailedLoginAttempts != 5 || !actual.IsLoginLocked(time.Now()) {
			t.Fatalf("genuine lock not preserved: count=%d err=%v", actual.FailedLoginAttempts, e)
		}
		if _, e = ordinary.Login(ctx, user.Email, fresh); !errors.Is(e, app.ErrLoginLocked) {
			t.Errorf("locked login err=%v", e)
		}
	})
	t.Run("self_change_revokes_other_sessions_and_fences_verified_login", func(t *testing.T) {
		user := makeUser(t, 12)
		keep, e := ordinary.Login(ctx, user.Email, old)
		if e != nil {
			t.Fatal(e)
		}
		other, e := ordinary.Login(ctx, user.Email, old)
		if e != nil {
			t.Fatal(e)
		}
		auth, e := ordinary.Authenticate(ctx, keep.SessionToken)
		if e != nil {
			t.Fatal(e)
		}
		paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
		done := make(chan error, 1)
		go func() { _, e := app.NewService(paused).Login(ctx, user.Email, old); done <- e }()
		wait(t, paused)
		if e = app.NewAccountService(second).ChangePassword(ctx, auth, old, next); e != nil {
			t.Fatal(e)
		}
		close(paused.release)
		if e = <-done; !errors.Is(e, app.ErrInvalidCredentials) {
			t.Errorf("stale login err=%v", e)
		}
		if _, e = ordinary.Authenticate(ctx, keep.SessionToken); e != nil {
			t.Errorf("current session not retained: %v", e)
		}
		if _, e = ordinary.Authenticate(ctx, other.SessionToken); !errors.Is(e, app.ErrUnauthenticated) {
			t.Errorf("other session err=%v", e)
		}
		checkCount(t, user.ID, 1)
		if _, e = ordinary.Login(ctx, user.Email, next); e != nil {
			t.Fatal(e)
		}
	})
	t.Run("logout_fences_stale_self_change", func(t *testing.T) {
		user := makeUser(t, 13)
		login, e := ordinary.Login(ctx, user.Email, old)
		if e != nil {
			t.Fatal(e)
		}
		auth, e := ordinary.Authenticate(ctx, login.SessionToken)
		if e != nil {
			t.Fatal(e)
		}
		paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
		done := make(chan error, 1)
		go func() { done <- app.NewAccountService(paused).ChangePassword(ctx, auth, old, next) }()
		wait(t, paused)
		if e = ordinary.Logout(ctx, login.SessionToken); e != nil {
			t.Fatal(e)
		}
		close(paused.release)
		if e = <-done; !errors.Is(e, app.ErrUnauthenticated) {
			t.Errorf("stale logged-out change err=%v", e)
		}
		actual, e := second.UserByID(ctx, user.ID)
		if e != nil || !security.VerifyPassword(actual.PasswordHash, old) {
			t.Error("logout did not fence credential write")
		}
		checkCount(t, user.ID, 0)
	})
	admin, e := first.CreateUser(ctx, "Synthetic admin", "fence-admin@example.invalid", oldHash, id.RoleAdmin)
	if e != nil {
		t.Fatal(e)
	}
	adminRepo := repo.NewWithContentScopes(db2, orgrepo.NewAdminScopeWriter(), contentrepo.NewAdminScopeWriter(opsrepo.NewAuditWriter()))
	t.Run("admin_password_replacement_fences_verified_login", func(t *testing.T) {
		user := makeUser(t, 14)
		paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
		done := make(chan error, 1)
		go func() { _, e := app.NewService(paused).Login(ctx, user.Email, old); done <- e }()
		wait(t, paused)
		if _, e := adminRepo.AdminUpsertUser(ctx, admin.ID, id.AdminUpsertUserInput{Name: user.Name, Email: user.Email, PasswordHash: freshHash, Role: id.RoleStudent}); e != nil {
			t.Fatal(e)
		}
		close(paused.release)
		if e := <-done; !errors.Is(e, app.ErrInvalidCredentials) {
			t.Errorf("stale login err=%v", e)
		}
		checkCount(t, user.ID, 0)
	})
	t.Run("admin_disable_fences_verified_login", func(t *testing.T) {
		user := makeUser(t, 15)
		paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
		done := make(chan error, 1)
		go func() { _, e := app.NewService(paused).Login(ctx, user.Email, old); done <- e }()
		wait(t, paused)
		active := false
		if _, e := adminRepo.AdminUpdateUser(ctx, admin.ID, user.ID, id.AdminUpdateUserInput{Active: &active}); e != nil {
			t.Fatal(e)
		}
		close(paused.release)
		if e := <-done; !errors.Is(e, app.ErrAccountDisabled) {
			t.Errorf("disabled login err=%v", e)
		}
		checkCount(t, user.ID, 0)
	})
	t.Run("admin_role_mutation_returns_current_identity", func(t *testing.T) {
		user := makeUser(t, 16)
		paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
		type result struct {
			out app.AuthResult
			err error
		}
		done := make(chan result, 1)
		go func() { out, e := app.NewService(paused).Login(ctx, user.Email, old); done <- result{out, e} }()
		wait(t, paused)
		role := id.RoleAdmin
		if _, e := adminRepo.AdminUpdateUser(ctx, admin.ID, user.ID, id.AdminUpdateUserInput{Role: &role}); e != nil {
			t.Fatal(e)
		}
		close(paused.release)
		got := <-done
		if got.err != nil || !got.out.User.HasRole(id.RoleAdmin) || got.out.User.HasRole(id.RoleStudent) {
			t.Errorf("stale identity result role=%v err=%v", got.out.User.Roles, got.err)
		}
		if got.out.SessionToken != "" {
			active, e := ordinary.Authenticate(ctx, got.out.SessionToken)
			if e != nil || !active.User.HasRole(id.RoleAdmin) {
				t.Errorf("session role not current: %v", e)
			}
		}
	})
	t.Run("concurrent_lock_fences_verified_login", func(t *testing.T) {
		user := makeUser(t, 17)
		paused := &pausedPasswordRepo{first, make(chan struct{}), make(chan struct{})}
		done := make(chan error, 1)
		go func() { _, e := app.NewService(paused).Login(ctx, user.Email, old); done <- e }()
		wait(t, paused)
		for i := 0; i < 5; i++ {
			if e := second.RecordFailedLogin(ctx, user.ID, oldHash, 5, 15*time.Minute); e != nil {
				t.Fatal(e)
			}
		}
		close(paused.release)
		if e := <-done; !errors.Is(e, app.ErrLoginLocked) {
			t.Errorf("concurrent lock login err=%v", e)
		}
		checkCount(t, user.ID, 0)
	})
	t.Run("pending_status_retains_existing_login_and_failed_counter_policy", func(t *testing.T) {
		user := makeUser(t, 18)
		if _, e := db.Exec(ctx, "UPDATE users SET status='pending' WHERE id=$1", user.ID); e != nil {
			t.Fatal(e)
		}
		if _, e := ordinary.Login(ctx, user.Email, "WrongPassword123!"); !errors.Is(e, app.ErrInvalidCredentials) {
			t.Errorf("pending wrong-password err=%v", e)
		}
		actual, e := second.UserByID(ctx, user.ID)
		if e != nil || actual.FailedLoginAttempts != 1 {
			t.Errorf("pending count=%d err=%v", actual.FailedLoginAttempts, e)
		}
		got, e := ordinary.Login(ctx, user.Email, old)
		if e != nil || got.User.Status != "pending" || got.User.FailedLoginAttempts != 0 {
			t.Errorf("pending login changed: status=%v count=%d err=%v", got.User.Status, got.User.FailedLoginAttempts, e)
		}
	})
	if !t.Failed() {
		t.Log("ACTUAL_PASSWORD_CREDENTIAL_REVOCATION_FENCE")
	}

}
