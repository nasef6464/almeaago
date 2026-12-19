package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// sqlTraceLog records every statement pgx executes, including statements inside
// transactions, so tests can prove N+1 work collapsed into batched statements.
type sqlTraceLog struct {
	mu   sync.Mutex
	sqls []string
}

func (l *sqlTraceLog) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	l.mu.Lock()
	l.sqls = append(l.sqls, data.SQL)
	l.mu.Unlock()
	return ctx
}

func (l *sqlTraceLog) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func (l *sqlTraceLog) reset() {
	l.mu.Lock()
	l.sqls = nil
	l.mu.Unlock()
}

func (l *sqlTraceLog) count(substring string) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	n := 0
	for _, sql := range l.sqls {
		if strings.Contains(sql, substring) {
			n++
		}
	}
	return n
}

func (l *sqlTraceLog) total() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.sqls)
}

const (
	abSchool     = "30000000-0000-4000-8000-000000000001"
	abTeacher    = "30000000-0000-4000-8000-000000000011"
	abClassA     = "30000000-0000-4000-8000-000000000021"
	abClassB     = "30000000-0000-4000-8000-000000000022"
	abUser1      = "30000000-0000-4000-8000-000000000031"
	abUser2      = "30000000-0000-4000-8000-000000000032"
	abUser3      = "30000000-0000-4000-8000-000000000033"
	abUser4      = "30000000-0000-4000-8000-000000000034"
	abUnknown    = "30000000-0000-4000-8000-000000000035"
	abAssessment = "30000000-0000-4000-8000-000000000041"
	abPath       = "30000000-0000-4000-8000-000000000051"
	abAssign1    = "30000000-0000-4000-8000-000000000061"
	abAssign2    = "30000000-0000-4000-8000-000000000062"
	abAssign3    = "30000000-0000-4000-8000-000000000063"
	abAssign4    = "30000000-0000-4000-8000-000000000064"
)

func newAssignmentBatchDB(t *testing.T) (*pgxpool.Pool, *sqlTraceLog) {
	t.Helper()
	dsn := os.Getenv("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL required: use disposable local PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	t.Cleanup(cancel)
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	trace := &sqlTraceLog{}
	cfg.ConnConfig.Tracer = trace
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	for _, table := range []string{
		"schools", "school_memberships", "school_membership_permissions", "school_contracts",
		"school_contract_modules", "school_supervisor_scopes", "teaching_assignments",
		"classes", "class_memberships", "user_roles", "assessments", "assessment_versions",
		"assessment_assignments", "assessment_assignment_users", "assessment_assignment_classes",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatalf("create temp table %s: %v", table, err)
		}
	}
	return db, trace
}

func seedAssignmentBatchFixture(t *testing.T, ctx context.Context, db *pgxpool.Pool) {
	t.Helper()
	statements := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,'BATCH-SCH','Batch school','active')`, []any{abSchool}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,'BATCH-CA','Class A','active'),($3::uuid,$2::uuid,'BATCH-CB','Class B','active')`, []any{abClassA, abSchool, abClassB}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active'),($1::uuid,$3::uuid,'active'),($1::uuid,$4::uuid,'active'),($5::uuid,$6::uuid,'active')`, []any{abClassA, abUser1, abUser2, abUser3, abClassB, abUser4}},
		{`INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'student'),($2::uuid,'student'),($3::uuid,'student'),($4::uuid,'student')`, []any{abUser1, abUser2, abUser3, abUser4}},
		{`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,status) VALUES($1::uuid,$2::uuid,$3::uuid,'active')`, []any{abSchool, abTeacher, abClassA}},
		{`INSERT INTO assessments(id,assessment_code,owner_type,owner_user_id,created_by,workflow_status,current_version,published_version,is_published,is_visible) VALUES($1::uuid,'BATCH-ASSESS','teacher',$2::uuid,$2::uuid,'approved',1,1,true,true)`, []any{abAssessment, abTeacher}},
		{`INSERT INTO assessment_versions(assessment_id,version,title,path_id,assessment_kind,normal_mode,version_status,published_at) VALUES($1::uuid,1,'Batch assignment',$2::uuid,'normal','exam','published',now())`, []any{abAssessment, abPath}},
		{`INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,created_by,created_at) VALUES($1::uuid,$5::uuid,1,$6::uuid,$7::uuid,now()-interval '4 minutes'),($2::uuid,$5::uuid,1,$6::uuid,$7::uuid,now()-interval '3 minutes'),($3::uuid,$5::uuid,1,$6::uuid,$7::uuid,now()-interval '2 minutes'),($4::uuid,$5::uuid,1,$6::uuid,$7::uuid,now()-interval '1 minute')`, []any{abAssign1, abAssign2, abAssign3, abAssign4, abAssessment, abSchool, abTeacher}},
		{`INSERT INTO assessment_assignment_classes(assignment_id,class_id) VALUES($1::uuid,$5::uuid),($2::uuid,$5::uuid),($3::uuid,$5::uuid),($4::uuid,$6::uuid)`, []any{abAssign1, abAssign2, abAssign3, abAssign4, abClassA, abClassB}},
		{`INSERT INTO assessment_assignment_users(assignment_id,user_id) VALUES($1::uuid,$4::uuid),($1::uuid,$5::uuid),($1::uuid,$6::uuid),($2::uuid,$4::uuid),($2::uuid,$5::uuid),($2::uuid,$6::uuid),($3::uuid,$4::uuid),($3::uuid,$5::uuid),($3::uuid,$6::uuid)`, []any{abAssign1, abAssign2, abAssign3, abUser1, abUser2, abUser3}},
	}
	for _, stmt := range statements {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatalf("seed assignment fixture: %v\n%s", err, stmt.sql)
		}
	}
}

func TestAssignmentListBatchesTargetsAndUserScopePostgres(t *testing.T) {
	db, trace := newAssignmentBatchDB(t)
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	seedAssignmentBatchFixture(t, ctx, db)
	repo := New(db, zeroScoreAudit{})

	t.Run("ListAssignments loads all targets once", func(t *testing.T) {
		trace.reset()
		page, err := repo.ListAssignments(ctx, abTeacher, []identity.Role{identity.RoleTeacher}, abAssessment, 1, 10)
		if err != nil {
			t.Fatalf("ListAssignments: %v", err)
		}
		got := make(map[string]bool, len(page.Items))
		for _, item := range page.Items {
			got[item.ID] = true
		}
		if len(page.Items) != 3 || !got[abAssign1] || !got[abAssign2] || !got[abAssign3] || got[abAssign4] {
			t.Fatalf("class scope leaked or dropped assignments: %+v", page.Items)
		}
		if page.HasMore {
			t.Fatal("unexpected HasMore")
		}
		// One list query, one batched target query, then three scope checks per
		// visible assignment and two for the out-of-scope assignment.
		if n := trace.count("assessment_assignment_users"); n != 1 {
			t.Fatalf("assignment targets must be loaded in one batch query; got %d target statements", n)
		}
		if n := trace.count("count(DISTINCT cm.user_id)"); n != 3 {
			t.Fatalf("one aggregated user-scope query per visible assignment expected; got %d", n)
		}
		if got := trace.total(); got != 13 {
			t.Fatalf("want 13 statements for 4 assignments and 3 users; got %d", got)
		}
	})

	t.Run("assignmentScopeAllows aggregates all user targets", func(t *testing.T) {
		trace.reset()
		err := repo.assignmentScopeAllows(ctx, db, abTeacher, []identity.Role{identity.RoleTeacher}, abSchool, abAssessment, []string{abClassA}, []string{abUser1, abUser1, abUser2, abUser3}, false)
		if err != nil {
			t.Fatalf("in-scope users rejected: %v", err)
		}
		if got := trace.total(); got != 3 {
			t.Fatalf("want 3 statements (manage, class scope, aggregated users); got %d", got)
		}
		if n := trace.count("count(DISTINCT cm.user_id)"); n != 1 {
			t.Fatalf("want one aggregated user-scope query; got %d", n)
		}

		trace.reset()
		err = repo.assignmentScopeAllows(ctx, db, abTeacher, []identity.Role{identity.RoleTeacher}, abSchool, abAssessment, []string{abClassA}, []string{abUser1, abUser4}, false)
		if !errors.Is(err, assessment.ErrConflict) {
			t.Fatalf("out-of-scope user must be rejected with ErrConflict; got %v", err)
		}
		if n := trace.count("count(DISTINCT cm.user_id)"); n != 1 {
			t.Fatalf("out-of-scope user batch must still be one query; got %d", n)
		}

		trace.reset()
		err = repo.assignmentScopeAllows(ctx, db, abTeacher, []identity.Role{identity.RoleTeacher}, abSchool, abAssessment, []string{abClassA}, []string{"not-a-uuid"}, false)
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "22P02" {
			t.Fatalf("malformed user id must keep the uuid parse error contract; got %v", err)
		}
	})

	t.Run("CreateAssignment batches user and class inserts", func(t *testing.T) {
		trace.reset()
		created, err := repo.CreateAssignment(ctx, abTeacher, []identity.Role{identity.RoleAdmin}, abAssessment, assessment.AssignmentWrite{
			SchoolID: abSchool,
			ClassIDs: []string{abClassA, abClassB},
			UserIDs:  []string{abUser1, abUser2, abUser3},
		})
		if err != nil {
			t.Fatalf("CreateAssignment: %v", err)
		}
		if len(created.UserIDs) != 3 || len(created.ClassIDs) != 2 {
			t.Fatalf("assignment targets missing: %+v", created)
		}
		if n := trace.count("INSERT INTO assessment_assignment_users"); n != 1 {
			t.Fatalf("want one batched user insert; got %d", n)
		}
		if n := trace.count("INSERT INTO assessment_assignment_classes"); n != 1 {
			t.Fatalf("want one batched class insert; got %d", n)
		}
		// 1 begin + 4 writes (version check, assignment, 2 target batches) + commit
		// + getAssignment (assignment, users, classes) = 9; only the 2 target
		// inserts are batched and nothing is per-target.
		if got := trace.total(); got != 9 {
			t.Fatalf("want 9 statements for a batched assignment create; got %d", got)
		}
		if n := trace.count("unnest("); n != 2 {
			t.Fatalf("both target inserts must use unnest; got %d", n)
		}

		for name, w := range map[string]assessment.AssignmentWrite{
			"duplicate user":  {SchoolID: abSchool, ClassIDs: []string{abClassA}, UserIDs: []string{abUser1, abUser1}},
			"duplicate class": {SchoolID: abSchool, ClassIDs: []string{abClassA, abClassA}, UserIDs: []string{abUser1}},
			"unknown user":    {SchoolID: abSchool, ClassIDs: []string{abClassA}, UserIDs: []string{abUser1, abUnknown}},
			"unknown class":   {SchoolID: abSchool, ClassIDs: []string{"30000000-0000-4000-8000-000000000099"}, UserIDs: []string{abUser1}},
		} {
			t.Run(name, func(t *testing.T) {
				_, err := repo.CreateAssignment(ctx, abTeacher, []identity.Role{identity.RoleAdmin}, abAssessment, w)
				if !errors.Is(err, assessment.ErrConflict) {
					t.Fatalf("want ErrConflict, got %v", err)
				}
			})
		}

		var count int
		if err := db.QueryRow(ctx, `SELECT count(*)::int FROM assessment_assignments WHERE assessment_id=$1::uuid`, abAssessment).Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != 5 {
			t.Fatalf("rejected creates must roll back; assignments=%d, want 5", count)
		}
	})
}
