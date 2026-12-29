package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestTeacherSessionsIncludePublishedQuestionCountsPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const teacher = "33000000-0000-4000-8000-000000000001"
	const school = "33000000-0000-4000-8000-000000000002"
	const sessionOne = "33000000-0000-4000-8000-000000000011"
	const sessionTwo = "33000000-0000-4000-8000-000000000012"
	_, err = db.Exec(ctx, `
		CREATE TEMP TABLE classroom_sessions(
			id uuid PRIMARY KEY, school_id uuid, class_id uuid, subject_id uuid, teacher_id uuid,
			status text, day text, period integer, published_mode text, active_batch_id uuid,
			active_question_ordinal integer, pin_expires_at timestamptz, revision integer,
			started_at timestamptz, ended_at timestamptz, created_at timestamptz, updated_at timestamptz
		);
		CREATE TEMP TABLE classroom_questions(
			id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, published_at timestamptz
		);
		INSERT INTO classroom_sessions VALUES
			('33000000-0000-4000-8000-000000000011', '33000000-0000-4000-8000-000000000002', gen_random_uuid(), gen_random_uuid(), '33000000-0000-4000-8000-000000000001', 'ended', '2026-12-17', 1, 'single', NULL, NULL, now(), 1, now(), now(), now(), now()),
			('33000000-0000-4000-8000-000000000012', '33000000-0000-4000-8000-000000000002', gen_random_uuid(), gen_random_uuid(), '33000000-0000-4000-8000-000000000001', 'ended', '2026-12-17', 2, 'batch', NULL, NULL, now(), 1, now(), now(), now(), now());
        -- The projection is visible only under an active teacher membership,
        -- exact teaching assignment and SMART_CLASSROOM contract. Seed the
        -- authority explicitly instead of relying on real school rows.
        CREATE TEMP TABLE schools(id uuid PRIMARY KEY,status text);
        CREATE TEMP TABLE classes(id uuid PRIMARY KEY,school_id uuid,status text);
        CREATE TEMP TABLE school_memberships(school_id uuid,user_id uuid,role text,status text);
        CREATE TEMP TABLE teaching_assignments(school_id uuid,teacher_id uuid,class_id uuid,subject_id uuid,status text);
        CREATE TEMP TABLE school_contracts(id uuid,school_id uuid,status text,valid_from timestamptz,valid_until timestamptz);
        CREATE TEMP TABLE school_contract_modules(contract_id uuid,module_code text,enabled boolean);
        INSERT INTO schools SELECT DISTINCT school_id,'active' FROM classroom_sessions;
        INSERT INTO classes SELECT DISTINCT class_id,school_id,'active' FROM classroom_sessions;
        INSERT INTO school_memberships SELECT DISTINCT school_id,teacher_id,'teacher','active' FROM classroom_sessions;
        INSERT INTO teaching_assignments SELECT DISTINCT school_id,teacher_id,class_id,subject_id,'active' FROM classroom_sessions;
        INSERT INTO school_contracts SELECT gen_random_uuid(),id,'active',NULL,NULL FROM schools;
        INSERT INTO school_contract_modules SELECT id,'SMART_CLASSROOM',true FROM school_contracts;
		INSERT INTO classroom_questions(session_id, published_at) VALUES
			('33000000-0000-4000-8000-000000000011', now()), ('33000000-0000-4000-8000-000000000011', now()), ('33000000-0000-4000-8000-000000000011', NULL),
			('33000000-0000-4000-8000-000000000012', NULL);
	`)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := New(db, nil).ListTeacherSessions(ctx, teacher, "", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 {
		t.Fatalf("sessions = %d, want 2", len(rows))
	}
	counts := map[string]int{}
	for _, row := range rows {
		counts[row.ID] = row.TotalQuestions
	}
	if counts[sessionOne] != 2 || counts[sessionTwo] != 0 {
		t.Fatalf("published question counts = %#v, want sessionOne=2 sessionTwo=0", counts)
	}
}
