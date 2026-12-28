package postgres

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestQuestionBankCanManageSchoolPostgres(t *testing.T) {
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
		"schools",
		"users",
		"user_roles",
		"classes",
		"school_memberships",
		"school_membership_permissions",
		"school_contracts",
		"school_contract_modules",
		"school_supervisor_scopes",
		"paths",
		"subjects",
		"questions",
		"question_versions",
		"question_options",
		"question_skill_links",
		"skills",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}

	const schoolA = "30000000-0000-4000-8000-000000000001"
	const schoolB = "30000000-0000-4000-8000-000000000002"
	const archivedSchool = "30000000-0000-4000-8000-000000000003"
	const supervisorUser = "30000000-0000-4000-8000-000000000011"
	const directorUser = "30000000-0000-4000-8000-000000000012"
	const revokedSupervisor = "30000000-0000-4000-8000-000000000013"
	const directorNoPerm = "30000000-0000-4000-8000-000000000014"
	const directorNoContract = "30000000-0000-4000-8000-000000000015"
	const memDirectorA = "30000000-0000-4000-8000-000000000021"
	const memNoPerm = "30000000-0000-4000-8000-000000000022"
	const memNoContract = "30000000-0000-4000-8000-000000000023"
	const contractA = "30000000-0000-4000-8000-000000000031"

	for idx, role := range map[string]string{supervisorUser: "supervisor", directorUser: "school_admin", revokedSupervisor: "supervisor", directorNoPerm: "school_admin", directorNoContract: "school_admin"} {
		if _, err := db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Fixture','x')`, idx, idx+"@example.invalid"); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(ctx, `INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, idx, role); err != nil {
			t.Fatal(err)
		}
	}
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{
			`INSERT INTO schools(id, code, name, status) VALUES
			  ($1::uuid, 'QB-A', 'مدرسة أ', 'active'),
			  ($2::uuid, 'QB-B', 'مدرسة ب', 'active'),
			  ($3::uuid, 'QB-ARC', 'مدرسة مؤرشفة', 'archived')`,
			[]any{schoolA, schoolB, archivedSchool},
		},
		{
			`INSERT INTO school_memberships(id, school_id, user_id, role, status) VALUES
			  ($1::uuid, $2::uuid, $3::uuid, 'school_admin', 'active'),
			  ($4::uuid, $2::uuid, $5::uuid, 'school_admin', 'active'),
			  ($6::uuid, $7::uuid, $8::uuid, 'school_admin', 'active'),
			  (uuidv7(),$2::uuid,$9::uuid,'supervisor','active'),
			  (uuidv7(),$2::uuid,$10::uuid,'supervisor','active')`,
			[]any{memDirectorA, schoolA, directorUser, memNoPerm, directorNoPerm, memNoContract, schoolB, directorNoContract, supervisorUser, revokedSupervisor},
		},
		{
			`INSERT INTO school_membership_permissions(membership_id, permission) VALUES
			  ($1::uuid, 'SCHOOL_ASSESSMENTS_MANAGE'),
			  ($2::uuid, 'SCHOOL_ASSESSMENTS_MANAGE')`,
			[]any{memDirectorA, memNoContract},
		},
		{
			`INSERT INTO school_contracts(id, school_id, status) VALUES
			  ($1::uuid, $2::uuid, 'active')`,
			[]any{contractA, schoolA},
		},
		{
			`INSERT INTO school_contract_modules(contract_id, module_code, enabled) VALUES
			  ($1::uuid, 'SCHOOL_ASSESSMENTS', true),($1::uuid,'QUESTION_BANK',true)`,
			[]any{contractA},
		},
		{
			`INSERT INTO school_supervisor_scopes(school_id, supervisor_user_id, scope_type, status) VALUES
			  ($1::uuid, $2::uuid, 'school', 'active'),
			  ($3::uuid, $2::uuid, 'school', 'active'),
			  ($1::uuid, $4::uuid, 'school', 'revoked')`,
			[]any{schoolA, supervisorUser, archivedSchool, revokedSupervisor},
		},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	repo := New(db, operationspg.NewAuditWriter())

	for _, tc := range []struct {
		name     string
		userID   string
		schoolID string
		want     bool
	}{
		{"supervisor scope active school", supervisorUser, schoolA, true},
		{"director membership active school", directorUser, schoolA, true},
		{"director missing SCHOOL_ASSESSMENTS_MANAGE denied", directorNoPerm, schoolA, false},
		{"director missing SCHOOL_ASSESSMENTS contract denied", directorNoContract, schoolB, false},
		{"supervisor archived school denied", supervisorUser, archivedSchool, false},
		{"supervisor cross-school denied", supervisorUser, schoolB, false},
		{"revoked supervisor denied", revokedSupervisor, schoolA, false},
	} {
		got, err := repo.CanManageSchool(ctx, tc.userID, tc.schoolID)
		if err != nil {
			t.Fatalf("%s: unexpected error: %v", tc.name, err)
		}
		if got != tc.want {
			t.Fatalf("%s: got %v want %v", tc.name, got, tc.want)
		}
	}

	// Challenge 2: OwnerSchoolID List must return platform + own school questions ONLY, excluding teacher private & foreign school questions.
	const pathID = "30000000-0000-4000-8000-000000000041"
	const subjID = "30000000-0000-4000-8000-000000000042"
	const qPlat = "30000000-0000-4000-8000-000000000051"
	const qSchA = "30000000-0000-4000-8000-000000000052"
	const qSchB = "30000000-0000-4000-8000-000000000053"
	const qTch = "30000000-0000-4000-8000-000000000054"

	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO paths(id, code, name, status) VALUES ($1::uuid, 'P-QB', 'مسار', 'active')`, []any{pathID}},
		{`INSERT INTO subjects(id, path_id, code, name, status) VALUES ($1::uuid, $2::uuid, 'S-QB', 'مادة', 'active')`, []any{subjID, pathID}},
		{
			`INSERT INTO questions(id, question_code, current_version, workflow_status, owner_type, owner_id, path_id, subject_id) VALUES
			  ($1::uuid, 'QB-PLAT', 1, 'approved', 'platform', NULL, $5::uuid, $6::uuid),
			  ($2::uuid, 'QB-SCH-A', 1, 'approved', 'school', $7::uuid, $5::uuid, $6::uuid),
			  ($3::uuid, 'QB-SCH-B', 1, 'approved', 'school', $8::uuid, $5::uuid, $6::uuid),
			  ($4::uuid, 'QB-TCH', 1, 'approved', 'teacher', $9::uuid, $5::uuid, $6::uuid)`,
			[]any{qPlat, qSchA, qSchB, qTch, pathID, subjID, schoolA, schoolB, supervisorUser},
		},
		{
			`INSERT INTO question_versions(question_id, version, question_type, text_content, correct_option_index) VALUES
			  ($1::uuid, 1, 'mcq', 'plat', 0),
			  ($2::uuid, 1, 'mcq', 'schA', 0),
			  ($3::uuid, 1, 'mcq', 'schB', 0),
			  ($4::uuid, 1, 'mcq', 'tch', 0)`,
			[]any{qPlat, qSchA, qSchB, qTch},
		},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	page, err := repo.List(ctx, question.ListQuery{OwnerSchoolID: schoolA, Page: 1, Limit: 20})
	if err != nil {
		t.Fatalf("List OwnerSchoolID failed: %v", err)
	}
	if len(page.Items) != 2 {
		t.Fatalf("expected 2 questions (platform + schoolA), got %d: %+v", len(page.Items), page.Items)
	}
	for _, item := range page.Items {
		if item.ID == qSchB || item.ID == qTch {
			t.Fatalf("List OwnerSchoolID leaked private question %s", item.ID)
		}
	}
}
