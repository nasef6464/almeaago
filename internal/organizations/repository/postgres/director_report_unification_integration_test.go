package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// Director report unification (2026-12-14): the legacy aggregate director
// report must agree with the directed result-summary contract. A platform
// assessment directed to the director's school counts exactly like a
// school-owned one: deduplicated targeted students across overlapping
// assignments, participation rate, latest-attempt average (never a false
// zero), started count, and strict other-school isolation.
func TestDirectorReportUnificationPostgres(t *testing.T) {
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
	for _, table := range []string{
		"schools", "classes", "class_memberships", "users",
		"school_memberships", "school_membership_permissions",
		"school_contracts", "school_contract_modules", "assessments",
		"assessment_assignments", "assessment_assignment_users",
		"assessment_assignment_classes", "assessment_attempts",
		"assessment_results",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}
	const (
		schoolA   = "32000000-0000-4000-8000-000000000001"
		schoolB   = "32000000-0000-4000-8000-000000000002"
		classA    = "32000000-0000-4000-8000-000000000011"
		classB    = "32000000-0000-4000-8000-000000000012"
		directorA = "32000000-0000-4000-8000-000000000021"
		directorB = "32000000-0000-4000-8000-000000000022"
		student1  = "32000000-0000-4000-8000-000000000031"
		student2  = "32000000-0000-4000-8000-000000000032"
		student3  = "32000000-0000-4000-8000-000000000033"
		exam      = "32000000-0000-4000-8000-000000000041"
		emptyExam = "32000000-0000-4000-8000-000000000042"
		assignAB  = "32000000-0000-4000-8000-000000000051"
		assignA   = "32000000-0000-4000-8000-000000000052"
		assignE   = "32000000-0000-4000-8000-000000000053"
		memberA   = "32000000-0000-4000-8000-000000000071"
		memberB   = "32000000-0000-4000-8000-000000000072"
		contractA = "32000000-0000-4000-8000-000000000073"
		contractB = "32000000-0000-4000-8000-000000000074"
	)
	stmts := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,'DA','A','active'),($2::uuid,'DB','B','active')`, []any{schoolA, schoolB}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$3::uuid,'CA','A','active'),($2::uuid,$3::uuid,'CB','B','active')`, []any{classA, classB, schoolA}},
		{`INSERT INTO users(id,email,password_hash,name,status) SELECT ('32000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'d'||n||'@example.invalid','x','D'||n,'active' FROM generate_series(21,33) n`, nil},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$3::uuid,'active'),($1::uuid,$4::uuid,'active'),($2::uuid,$5::uuid,'active')`, []any{classA, classB, student1, student2, student3}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active'),($1::uuid,$3::uuid,'student','active'),($1::uuid,$4::uuid,'student','active')`, []any{schoolA, student1, student2, student3}},
		{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$3::uuid,$5::uuid,'school_admin','active'),($2::uuid,$4::uuid,$6::uuid,'school_admin','active')`, []any{memberA, memberB, schoolA, schoolB, directorA, directorB}},
		{`INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1::uuid,'SCHOOL_REPORTS_AGGREGATE_VIEW'),($2::uuid,'SCHOOL_ASSESSMENTS_MANAGE')`, []any{memberA, memberB}},
		{`INSERT INTO school_contracts(id,school_id,status) VALUES($1::uuid,$3::uuid,'active'),($2::uuid,$4::uuid,'active')`, []any{contractA, contractB, schoolA, schoolB}},
		{`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1::uuid,'SCHOOL_ASSESSMENTS',true),($2::uuid,'SCHOOL_ASSESSMENTS',true)`, []any{contractA, contractB}},
		// Platform-owned assessment directed to school A: the legacy report
		// used to hide it entirely because it required school ownership.
		{`INSERT INTO assessments(id,assessment_code,owner_type,owner_school_id,created_by,workflow_status,current_version,published_version,is_published,is_visible) VALUES($1::uuid,'DIR-PLATFORM','platform',NULL,$3::uuid,'approved',1,1,true,true),($2::uuid,'DIR-EMPTY','platform',NULL,$3::uuid,'approved',1,1,true,true)`, []any{exam, emptyExam, directorA}},
		{`INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,status,created_by) VALUES($1::uuid,$4::uuid,1,$6::uuid,'active',$7::uuid),($2::uuid,$4::uuid,1,$6::uuid,'active',$7::uuid),($3::uuid,$5::uuid,1,$6::uuid,'active',$7::uuid)`, []any{assignAB, assignA, assignE, exam, emptyExam, schoolA, directorA}},
		{`INSERT INTO assessment_assignment_classes(assignment_id,class_id) VALUES($1::uuid,$4::uuid),($1::uuid,$5::uuid),($2::uuid,$4::uuid),($3::uuid,$4::uuid)`, []any{assignAB, assignA, assignE, classA, classB}},
	}
	for _, s := range stmts {
		if _, err := db.Exec(ctx, s.sql, s.args...); err != nil {
			t.Fatal(err)
		}
	}
	// student1 submitted twice (100 then latest 0), student2 submitted 50,
	// student3 only started. Overlapping assignments must not double count.
	attempts := []struct {
		id, student, status string
		number              int
		score               float64
		finalized           string
	}{
		{"32000000-0000-4000-8000-000000000081", student1, "submitted", 1, 100, "2026-12-14T10:00:00Z"},
		{"32000000-0000-4000-8000-000000000082", student1, "submitted", 2, 0, "2026-12-14T11:00:00Z"},
		{"32000000-0000-4000-8000-000000000083", student2, "submitted", 1, 50, "2026-12-14T10:30:00Z"},
		{"32000000-0000-4000-8000-000000000084", student3, "in_progress", 1, 0, "2026-12-14T10:45:00Z"},
	}
	for _, a := range attempts {
		if _, err := db.Exec(ctx, `INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,attempt_number,status,submitted_at) VALUES($1::uuid,$2::uuid,1,$3::uuid,$4::uuid,$5,$6,CASE WHEN $6='submitted' THEN $7::timestamptz END)`, a.id, exam, a.student, assignAB, a.number, a.status, a.finalized); err != nil {
			t.Fatal(err)
		}
		if a.status != "submitted" {
			continue
		}
		if _, err := db.Exec(ctx, `INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed,finalized_at) VALUES($1::uuid,$2::uuid,1,$3::uuid,$4,2,$5,$6,0,$7,$8::timestamptz)`, a.id, exam, a.student, a.score, int(a.score)/50, 2-int(a.score)/50, a.score >= 60, a.finalized); err != nil {
			t.Fatal(err)
		}
	}

	report, err := readDirectorAssessmentReport(ctx, db, directorA, schoolA, exam)
	if err != nil {
		t.Fatalf("platform assessment directed to own school must be reported: %v", err)
	}
	if report.Audience.Targeted != 3 || report.Participation.Completed != 2 ||
		report.Participation.NotCompleted != 1 {
		t.Fatalf("deduplicated audience wrong: %+v", report)
	}
	if report.Participation.Started == nil || *report.Participation.Started != 3 {
		t.Fatalf("started must count submitted + in-progress targeted students: %+v", report.Participation)
	}
	if math.Abs(report.Participation.Rate-66.67) > 0.01 {
		t.Fatalf("participation rate=%v want 66.67", report.Participation.Rate)
	}
	if report.Scores.Average == nil || math.Abs(*report.Scores.Average-25) > 0.01 {
		t.Fatalf("latest-attempt average=%v want 25", report.Scores.Average)
	}
	if report.Scores.Highest == nil || *report.Scores.Highest != 50 ||
		report.Scores.Lowest == nil || *report.Scores.Lowest != 0 {
		t.Fatalf("highest/lowest wrong: %+v", report.Scores)
	}
	for _, missing := range report.Coverage.MissingEvidence {
		if missing == "started_attempts" {
			t.Fatalf("started evidence is now loaded and must not be reported missing: %+v", report.Coverage)
		}
	}
	if _, err := readDirectorAssessmentReport(ctx, db, directorB, schoolB, exam); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("other-school director must not read report: %v", err)
	}
	if _, err := readDirectorAssessmentReport(ctx, db, directorA, schoolB, exam); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("director must not read through another school context: %v", err)
	}

	empty, err := readDirectorAssessmentReport(ctx, db, directorA, schoolA, emptyExam)
	if err != nil {
		t.Fatal(err)
	}
	if empty.Audience.Targeted != 2 || empty.Participation.Completed != 0 ||
		empty.Participation.Rate != 0 || empty.Scores.Average != nil ||
		empty.Participation.Started == nil || *empty.Participation.Started != 0 {
		t.Fatalf("no-submission report must show participation 0 and no false average: %+v", empty)
	}
}
