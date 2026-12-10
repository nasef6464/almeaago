package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

const (
	guardRaceCourse = "00000000-0000-4000-8000-0000000000a1"
	guardRaceUser   = "00000000-0000-4000-8000-0000000000b1"
)

func enrollmentGuardRacePool(t *testing.T) (*pgxpool.Pool, context.Context, string) {
	t.Helper()
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("isolated PostgreSQL required")
	}
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	// Shared schemas (unlike TEMP tables) are needed for concurrent sessions.
	// Restrict creation to the disposable CI loopback database.
	if cfg.ConnConfig.Host != "127.0.0.1" || cfg.ConnConfig.Database != "almeaa" {
		t.Fatal("enrollment concurrency test requires the isolated loopback CI database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	schema := fmt.Sprintf("enrollment_guard_%d", time.Now().UnixNano())
	cfg.MaxConns = 4
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",pg_catalog"
	cfg.ConnConfig.RuntimeParams["application_name"] = schema
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	if _, err = db.Exec(ctx, "CREATE SCHEMA "+pgx.Identifier{schema}.Sanitize()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanup, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		if _, err := db.Exec(cleanup, "DROP SCHEMA "+pgx.Identifier{schema}.Sanitize()+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	for _, sql := range []string{
		`CREATE TABLE courses(id uuid PRIMARY KEY,title text,is_published boolean,is_visible boolean,workflow_status text,presentation jsonb)`,
		`CREATE TABLE commerce_products(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text UNIQUE,product_type text,name text,description text,status text,access_mode text,price_minor bigint,currency text,course_id uuid REFERENCES courses(id),is_visible boolean,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),CHECK (access_mode<>'free' OR price_minor=0))`,
		`CREATE UNIQUE INDEX ON commerce_products(course_id) WHERE course_id IS NOT NULL`,
		`CREATE TABLE commerce_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),subject_type text,user_id uuid,product_id uuid REFERENCES commerce_products(id),source_type text,source_id text,status text,starts_at timestamptz,expires_at timestamptz,idempotency_key text UNIQUE,metadata jsonb,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`,
		`CREATE TABLE audit_probe(actor_id uuid)`,
	} {
		if _, err = db.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = db.Exec(ctx, `INSERT INTO courses VALUES ($1,'synthetic',true,true,'approved','{}')`, guardRaceCourse); err != nil {
		t.Fatal(err)
	}
	return db, ctx, schema
}

func TestEnrollFreeCourseConcurrentPaidOfferPostgres(t *testing.T) {
	for _, scenario := range []string{"create_paid", "update_free_to_paid"} {
		t.Run(scenario, func(t *testing.T) {
			db, ctx, appName := enrollmentGuardRacePool(t)
			code := "course_" + guardRaceCourse
			insert := `INSERT INTO commerce_products(code,product_type,name,status,access_mode,price_minor,currency,course_id,is_visible) VALUES ($1,'course','synthetic','active',$2,$3,'SAR',$4,true)`
			if scenario == "update_free_to_paid" {
				if _, err := db.Exec(ctx, insert, code, "free", 0, guardRaceCourse); err != nil {
					t.Fatal(err)
				}
			}
			tx, err := db.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer tx.Rollback(ctx)
			var pid int32
			if err = tx.QueryRow(ctx, "SELECT pg_backend_pid()").Scan(&pid); err != nil {
				t.Fatal(err)
			}
			if scenario == "create_paid" {
				_, err = tx.Exec(ctx, insert, code, "paid", 5000, guardRaceCourse)
			} else {
				_, err = tx.Exec(ctx, `UPDATE commerce_products SET access_mode='paid',price_minor=5000 WHERE course_id=$1`, guardRaceCourse)
			}
			if err != nil {
				t.Fatal(err)
			}

			type result struct {
				enrolled bool
				err      error
			}
			done := make(chan result, 1)
			workerCtx, cancel := context.WithCancel(ctx)
			defer cancel()
			go func() {
				response, err := New(db, nil).EnrollFreeCourse(workerCtx, guardRaceUser, guardRaceCourse)
				done <- result{response.Enrolled, err}
			}()

			// Do not use a sleep as evidence of contention. For update_free_to_paid,
			// observe the actual FOR UPDATE blocking relationship before committing.
			// For create_paid, EnrollFreeCourse no longer synthesizes an implicit free
			// product and may refuse immediately with ErrCoursePurchaseRequired.
			deadline := time.NewTimer(10 * time.Second)
			defer deadline.Stop()
			ticker := time.NewTicker(25 * time.Millisecond)
			defer ticker.Stop()
			blocked := false
			var res result
			haveRes := false
			for !blocked && !haveRes {
				select {
				case early := <-done:
					if scenario == "update_free_to_paid" {
						t.Fatalf("enrollment returned before observing contention: %+v", early)
					}
					res = early
					haveRes = true
				case <-deadline.C:
					t.Fatal("never observed enrollment blocked by paid offer transaction")
				case <-ticker.C:
					if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND pid<>$2 AND $2=ANY(pg_blocking_pids(pid)))`, appName, pid).Scan(&blocked); err != nil {
						t.Fatal(err)
					}
				}
			}
			if err = tx.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			if !haveRes {
				select {
				case res = <-done:
				case <-ctx.Done():
					t.Fatal(ctx.Err())
				}
			}
			if res.enrolled || !errors.Is(res.err, ErrCoursePurchaseRequired) {
				t.Fatalf("paid offer must win: %+v", res)
			}
			var offers, grants int
			var unchanged bool
			if err = db.QueryRow(ctx, `SELECT count(*),bool_and(access_mode='paid' AND price_minor=5000) FROM commerce_products`).Scan(&offers, &unchanged); err != nil || offers != 1 || !unchanged {
				t.Fatalf("paid offer changed: %d %v %v", offers, unchanged, err)
			}
			if err = db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements`).Scan(&grants); err != nil || grants != 0 {
				t.Fatalf("unexpected entitlement: %d %v", grants, err)
			}
		})
	}
}

var errEnrollmentGuardAudit = errors.New("synthetic audit failure")

type enrollmentGuardFailAudit struct{}

func (enrollmentGuardFailAudit) WriteTx(ctx context.Context, tx pgx.Tx, event operations.AuditEvent) error {
	if tx == nil {
		return errors.New("missing transaction")
	}
	if _, err := tx.Exec(ctx, `INSERT INTO audit_probe(actor_id) VALUES($1)`, event.ActorUserID); err != nil {
		return err
	}
	return errEnrollmentGuardAudit
}

func TestEnrollFreeCourseAuditRollbackPostgres(t *testing.T) {
	db, ctx, _ := enrollmentGuardRacePool(t)
	if _, err := db.Exec(ctx, `INSERT INTO commerce_products(code,product_type,name,status,access_mode,price_minor,currency,course_id,is_visible) VALUES ($1,'course','synthetic','active','free',0,'SAR',$2,true)`, "course_"+guardRaceCourse, guardRaceCourse); err != nil {
		t.Fatal(err)
	}
	response, err := New(db, enrollmentGuardFailAudit{}).EnrollFreeCourse(ctx, guardRaceUser, guardRaceCourse)
	if !errors.Is(err, errEnrollmentGuardAudit) || response.Success || response.Enrolled {
		t.Fatalf("audit failure must abort enrollment: %+v %v", response, err)
	}
	var offers, grants, audit int
	if err = db.QueryRow(ctx, `SELECT (SELECT count(*) FROM commerce_products),(SELECT count(*) FROM commerce_entitlements),(SELECT count(*) FROM audit_probe)`).Scan(&offers, &grants, &audit); err != nil || offers != 1 || grants != 0 || audit != 0 {
		t.Fatalf("transaction leaked rows: offers=%d grants=%d audit=%d err=%v", offers, grants, audit, err)
	}
}
