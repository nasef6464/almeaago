package postgres

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	"os"
	"testing"
	"time"
)

type failingDraftAudit struct{}

func (failingDraftAudit) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error {
	return errors.New("test audit unavailable")
}
func TestGoalPolicyDraftPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable migrated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close(context.Background())
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	get := func(sql string, args ...any) string {
		t.Helper()
		var id string
		if e := tx.QueryRow(ctx, sql, args...).Scan(&id); e != nil {
			t.Fatal(e)
		}
		return id
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, e := tx.Exec(ctx, sql, args...); e != nil {
			t.Fatal(e)
		}
	}
	path := get("INSERT INTO paths(code,name) VALUES('draft-policy-fixture','Path') RETURNING id::text")
	otherPath := get("INSERT INTO paths(code,name) VALUES('draft-policy-other-fixture','Other') RETURNING id::text")
	subject := get("INSERT INTO subjects(path_id,code,name) VALUES($1,'draft','Subject') RETURNING id::text", path)
	outsideSubject := get("INSERT INTO subjects(path_id,code,name) VALUES($1,'draft','Subject') RETURNING id::text", otherPath)
	main := get("INSERT INTO skills(subject_id,kind,code,name) VALUES($1,'main','main','Main') RETURNING id::text", subject)
	child := get("INSERT INTO skills(subject_id,parent_skill_id,kind,code,name) VALUES($1,$2,'sub','child','Child') RETURNING id::text", subject, main)
	other := get("INSERT INTO skills(subject_id,kind,code,name) VALUES($1,'main','main','Other') RETURNING id::text", outsideSubject)
	inactive := get("INSERT INTO skills(subject_id,kind,code,name,status) VALUES($1,'main','inactive','Inactive','inactive') RETURNING id::text", subject)
	actor := get("INSERT INTO users(email,name,password_hash) VALUES('draft-policy-fixture@example.invalid','Fixture','fixture') RETURNING id::text")
	exec("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", actor)
	student := get("INSERT INTO users(email,name,password_hash) VALUES('draft-policy-student@example.invalid','Fixture','fixture') RETURNING id::text")
	input := func(ids ...string) learningapp.GoalPolicyDraftInput {
		v := learningapp.GoalPolicyDraftInput{PathID: path, MinimumEvidence: 3, MaxEvidenceAgeDays: 30}
		for _, id := range ids {
			v.Skills = append(v.Skills, learningapp.GoalPolicyDraftSkill{SkillID: id, Weight: 2})
		}
		return v
	}
	count := func(sql string, args ...any) int {
		t.Helper()
		var n int
		if err := tx.QueryRow(ctx, sql, args...).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	for _, tc := range []struct {
		actor string
		in    learningapp.GoalPolicyDraftInput
		audit AuditWriter
		want  error
	}{
		{actor, input(main, child), testBookingAuditWriter{}, learningapp.ErrInvalidInput},
		{actor, input(other), testBookingAuditWriter{}, learningapp.ErrInvalidInput},
		{actor, input(inactive), testBookingAuditWriter{}, learningapp.ErrInvalidInput},
		{student, input(child), testBookingAuditWriter{}, learningapp.ErrForbidden},
		{actor, input(child), failingDraftAudit{}, nil},
	} {
		probe, e := tx.Begin(ctx)
		if e != nil {
			t.Fatal(e)
		}
		_, e = createGoalPolicyDraftTx(ctx, probe, tc.actor, tc.in, tc.audit)
		if e == nil || (tc.want != nil && !errors.Is(e, tc.want)) {
			t.Fatalf("invalid draft accepted: %v", e)
		}
		if e = probe.Rollback(ctx); e != nil {
			t.Fatal(e)
		}
		if count("SELECT count(*) FROM readiness_goal_versions WHERE path_id=$1", path) != 0 {
			t.Fatal("partial draft persisted")
		}
	}
	out, e := createGoalPolicyDraftTx(ctx, tx, actor, input(child), testBookingAuditWriter{})
	if e != nil {
		t.Fatal(e)
	}
	if out.Status != "draft" || out.Version != "v1" || out.PolicyVersion != "shadow-v1" || len(out.Skills) != 1 || out.Skills[0].ParentSkillID != main {
		t.Fatalf("%+v", out)
	}
	if count("SELECT count(*) FROM readiness_goal_versions WHERE goal_id=$1 AND published_at IS NULL AND published_by IS NULL AND require_reviewed_families", out.GoalID) != 1 || count("SELECT count(*) FROM readiness_goal_skills WHERE goal_id=$1 AND skill_id=$2 AND weight=2", out.GoalID, child) != 1 || count("SELECT count(*) FROM audit_logs WHERE resource_id=$1 AND action='learning.goal_policy.draft.create'", out.GoalID) != 1 {
		t.Fatal("draft/audit did not persist")
	}
	if _, _, e = readPublishedCoverageGoal(ctx, tx, out.GoalID, out.Version, time.Now()); !errors.Is(e, ErrCoverageGoalUnavailable) {
		t.Fatalf("draft exposed: %v", e)
	}
}
