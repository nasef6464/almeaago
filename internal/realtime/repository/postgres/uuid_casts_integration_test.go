package postgres

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// singleConnPool keeps TEMP tables and their queries on one connection.
func singleConnPool(t *testing.T, tracer *sqlTraceTracer) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	if tracer != nil {
		cfg.ConnConfig.Tracer = tracer
	}
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestIsCanonicalUUID(t *testing.T) {
	cases := map[string]bool{
		"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1": true,
		"":                                     false,
		"not-a-uuid":                           false,
		"AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAA1": false,
		"aaaaaaaaaaaa4aaa8aaaaaaaaaaaaaaa1":    false,
		"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa":  false,
	}
	for value, want := range cases {
		if got := isCanonicalUUID(value); got != want {
			t.Fatalf("isCanonicalUUID(%q) = %v, want %v", value, got, want)
		}
	}
}

func TestLoadReportStudentNamesUUIDFilterPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	tracer := newSQLTraceTracer()
	pool := singleConnPool(t, tracer)
	const (
		studentOne = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"
		studentTwo = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"
	)
	if _, err := pool.Exec(ctx, `
		CREATE TEMP TABLE users(id uuid PRIMARY KEY, name text);
		INSERT INTO users VALUES
			('`+studentOne+`', 'سارة'),
			('`+studentTwo+`', 'ليان');
	`); err != nil {
		t.Fatal(err)
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	names, err := loadReportStudentNames(traceLabel(ctx, "reportNames"), tx, []string{
		studentTwo, "not-a-uuid", studentOne, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
	})
	if err != nil {
		t.Fatalf("loadReportStudentNames must ignore non-matching/invalid roster ids: %v", err)
	}
	if len(names) != 2 || names[studentOne] != "سارة" || names[studentTwo] != "ليان" {
		t.Fatalf("student names = %#v, want the two matching users", names)
	}
	joined := strings.Join(tracer.statements("reportNames"), "\n")
	if !strings.Contains(joined, "id = ANY($1::uuid[])") {
		t.Fatalf("report name lookup did not use a uuid[] parameter: %s", joined)
	}
	if strings.Contains(joined, "id::text = ANY") {
		t.Fatalf("report name lookup still filters through a text cast: %s", joined)
	}

	invalidNames, err := loadReportStudentNames(traceLabel(ctx, "reportNamesInvalid"), tx, []string{"not-a-uuid", "still-not-a-uuid"})
	if err != nil {
		t.Fatalf("all-invalid roster must not reach the uuid cast: %v", err)
	}
	if len(invalidNames) != 0 {
		t.Fatalf("invalid roster names = %#v, want empty", invalidNames)
	}
	if statements := tracer.statements("reportNamesInvalid"); len(statements) != 0 {
		t.Fatalf("all-invalid roster unexpectedly queried: %v", statements)
	}
}

func TestCreateRemedialScheduleUUIDSkillFilterPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	tracer := newSQLTraceTracer()
	pool := singleConnPool(t, tracer)
	const (
		teacherID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"
		skillID   = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2"
	)
	if _, err := pool.Exec(ctx, `
		CREATE TEMP TABLE users(id uuid PRIMARY KEY, name text);
		CREATE TEMP TABLE skills(id uuid PRIMARY KEY, name text);
		CREATE TEMP TABLE classroom_remedial_schedules(
			id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
			source_session_id uuid, school_id uuid, class_id uuid, subject_id uuid, teacher_id uuid,
			skill_id uuid, skill_name text, title text, scheduled_at timestamptz, duration_minutes integer,
			provider text, meeting_url text, target_student_ids jsonb, status text,
			created_at timestamptz DEFAULT now()
		);
		CREATE TEMP TABLE audit_logs(
			id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_user_id uuid, action text,
			resource_type text, resource_id text, status text, metadata jsonb,
			created_at timestamptz DEFAULT now()
		);
		INSERT INTO users VALUES ('`+teacherID+`', 'معلم');
		INSERT INTO skills VALUES ('`+skillID+`', 'مهارة الجبر');
	`); err != nil {
		t.Fatal(err)
	}
	repo := New(pool, operationsrepo.NewAuditWriter())
	baseRecord := realtime.CreateRemedialScheduleRecord{
		SchoolID:         newTestUUID(),
		ClassID:          newTestUUID(),
		SubjectID:        newTestUUID(),
		TeacherID:        teacherID,
		SkillName:        "مهارة الجبر",
		Title:            "حصة دعم وتقوية",
		ScheduledAt:      time.Now().UTC().Add(24 * time.Hour),
		DurationMinutes:  45,
		Provider:         realtime.RemedialInternal,
		TargetStudentIDs: []string{},
	}
	existing := baseRecord
	existing.SkillID = skillID
	out, err := repo.CreateRemedialSchedule(traceLabel(ctx, "remedialExisting"), existing)
	if err != nil {
		t.Fatalf("CreateRemedialSchedule with existing skill: %v", err)
	}
	if out.ID == "" || out.SkillID != skillID {
		t.Fatalf("remedial schedule = %#v, want skill %s", out, skillID)
	}

	missing := baseRecord
	missing.SkillID = newTestUUID()
	if _, err = repo.CreateRemedialSchedule(traceLabel(ctx, "remedialMissing"), missing); !errors.Is(err, realtime.ErrInvalidInput) {
		t.Fatalf("missing valid skill uuid: err = %v, want ErrInvalidInput", err)
	}
	malformed := baseRecord
	malformed.SkillID = "not-a-uuid"
	if _, err = repo.CreateRemedialSchedule(traceLabel(ctx, "remedialMalformed"), malformed); !errors.Is(err, realtime.ErrInvalidInput) {
		t.Fatalf("malformed skill id: err = %v, want ErrInvalidInput", err)
	}
	for _, statement := range tracer.statements("remedialMalformed") {
		lower := strings.ToLower(statement)
		if strings.Contains(lower, "from skills") || strings.Contains(lower, "insert into classroom_remedial_schedules") {
			t.Fatalf("malformed skill id must be rejected before touching skills/schedules: %s", statement)
		}
	}

	existingSQL := strings.Join(tracer.statements("remedialExisting"), "\n")
	if !strings.Contains(existingSQL, "FROM skills WHERE id=$1::uuid") {
		t.Fatalf("skill existence check did not compare uuid directly: %s", existingSQL)
	}
	if strings.Contains(existingSQL, "FROM skills WHERE id::text") {
		t.Fatalf("skill existence check still filters through a text cast: %s", existingSQL)
	}
	missingSQL := strings.Join(tracer.statements("remedialMissing"), "\n")
	if !strings.Contains(missingSQL, "FROM skills WHERE id=$1::uuid") {
		t.Fatalf("missing-skill check did not compare uuid directly: %s", missingSQL)
	}
}
