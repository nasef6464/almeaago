package postgres

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func TestNominationScopeIdempotencyAndReview(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	suffix := fmt.Sprint(time.Now().UnixNano())
	id := func(sql string, args ...any) string {
		t.Helper()
		var v string
		if err := db.QueryRow(ctx, sql, args...).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	user := func(role string) string {
		v := id("INSERT INTO users(email,name,password_hash) VALUES($1,$2,'test-only') RETURNING id::text", role+suffix+"@example.invalid", role)
		exec("INSERT INTO user_roles(user_id,role) VALUES($1::uuid,$2)", v, role)
		return v
	}
	teacher, student, supervisor := user("teacher"), user("student"), user("supervisor")
	outsider := id("INSERT INTO users(email,name,password_hash) VALUES($1,'outsider','test-only') RETURNING id::text", "outsider"+suffix+"@example.invalid")
	exec("INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'supervisor')", outsider)
	school := id("INSERT INTO schools(code,name) VALUES($1,'Test school') RETURNING id::text", "nom-"+suffix)
	other := id("INSERT INTO schools(code,name) VALUES($1,'Other school') RETURNING id::text", "other-"+suffix)
	class := id("INSERT INTO classes(school_id,code,name) VALUES($1::uuid,'A','Class A') RETURNING id::text", school)
	wrongClass := id("INSERT INTO classes(school_id,code,name) VALUES($1::uuid,'B','Class B') RETURNING id::text", school)
	path := id("INSERT INTO paths(code,name) VALUES($1,'Test path') RETURNING id::text", "nom-"+suffix)
	subject := id("INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'M','Math') RETURNING id::text", path)
	wrongSubject := id("INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'E','English') RETURNING id::text", path)
	for _, v := range []struct{ user, school, role string }{{teacher, school, "teacher"}, {student, school, "student"}, {supervisor, school, "supervisor"}, {outsider, other, "supervisor"}} {
		exec("INSERT INTO school_memberships(school_id,user_id,role) VALUES($1::uuid,$2::uuid,$3)", v.school, v.user, v.role)
	}
	exec("INSERT INTO class_memberships(class_id,user_id) VALUES($1::uuid,$2::uuid)", class, student)
	exec("INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid)", school, teacher, class, subject)
	exec("INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id) VALUES($1::uuid,$2::uuid,'class',$3::uuid)", school, supervisor, class)
	exec("INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type) VALUES($1::uuid,$2::uuid,'school')", other, outsider)
	in := rewards.NominationInput{SchoolID: school, ClassID: class, SubjectID: subject, StudentID: student, Reason: "Review evidence", RequestID: id("SELECT uuidv7()::text")}
	repo := New(db, auditStub{})
	invalid := in
	invalid.ClassID = wrongClass
	if _, err := repo.SubmitNomination(ctx, teacher, invalid); !errors.Is(err, rewards.ErrNominationForbidden) {
		t.Fatalf("wrong class %v", err)
	}
	invalid = in
	invalid.SubjectID = wrongSubject
	if _, err := repo.SubmitNomination(ctx, teacher, invalid); !errors.Is(err, rewards.ErrNominationForbidden) {
		t.Fatalf("wrong subject %v", err)
	}
	if _, err := New(db, rejectedRewardAudit{errors.New("audit failed")}).SubmitNomination(ctx, teacher, in); err == nil {
		t.Fatal("audit failure committed")
	}
	var wg sync.WaitGroup
	results := make(chan rewards.Nomination, 2)
	errs := make(chan error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); v, e := repo.SubmitNomination(ctx, teacher, in); results <- v; errs <- e }()
	}
	wg.Wait()
	first, second := <-results, <-results
	if a, b := <-errs, <-errs; a != nil || b != nil || first.ID == "" || first.ID != second.ID {
		t.Fatalf("idempotency: %v %v", a, b)
	}
	if first.CreatedAt.IsZero() || !first.CreatedAt.Equal(second.CreatedAt) || first.FinishedAt != nil || second.FinishedAt != nil {
		t.Fatal("pending nomination timestamps must be immutable and unfinished")
	}
	invalid = in
	invalid.Reason = "Changed"
	if _, err := repo.SubmitNomination(ctx, teacher, invalid); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("changed payload %v", err)
	}
	invalid = in
	invalid.RequestID = id("SELECT uuidv7()::text")
	if _, err := repo.SubmitNomination(ctx, teacher, invalid); !errors.Is(err, rewards.ErrConflict) {
		t.Fatalf("second pending nomination %v", err)
	}
	if items, err := repo.ListNominations(ctx, supervisor, true, school, ""); err != nil || len(items) != 1 {
		t.Fatalf("supervisor scope %v count %d", err, len(items))
	}
	if items, err := repo.ListNominations(ctx, outsider, true, school, ""); err != nil || len(items) != 0 {
		t.Fatalf("foreign list %v count %d", err, len(items))
	}
	if err := repo.FinishNomination(ctx, outsider, first.ID, true); !errors.Is(err, rewards.ErrNotFound) {
		t.Fatalf("foreign review %v", err)
	}
	if err := repo.FinishNomination(ctx, teacher, first.ID, true); !errors.Is(err, rewards.ErrNotFound) {
		t.Fatalf("self review %v", err)
	}
	if err := New(db, rejectedRewardAudit{errors.New("audit failed")}).FinishNomination(ctx, supervisor, first.ID, true); err == nil {
		t.Fatal("review audit failure committed")
	}
	if err := repo.FinishNomination(ctx, supervisor, first.ID, true); err != nil {
		t.Fatal(err)
	}
	reviewed, err := repo.ListNominations(ctx, supervisor, true, school, "")
	if err != nil || len(reviewed) != 1 || reviewed[0].FinishedAt == nil || reviewed[0].FinishedAt.Before(reviewed[0].CreatedAt) || reviewed[0].Status != "reviewed" {
		t.Fatalf("persisted review time missing: %+v %v", reviewed, err)
	}
	reviewTime := *reviewed[0].FinishedAt
	if err := repo.FinishNomination(ctx, supervisor, first.ID, true); err != nil {
		t.Fatalf("review retry %v", err)
	}
	retried, err := repo.ListNominations(ctx, teacher, false, school, "")
	if err != nil || len(retried) != 1 || retried[0].FinishedAt == nil || !retried[0].FinishedAt.Equal(reviewTime) {
		t.Fatalf("idempotent review changed stored time: %+v %v", retried, err)
	}

	if err := repo.FinishNomination(ctx, teacher, first.ID, false); !errors.Is(err, rewards.ErrConflict) {
		t.Fatalf("reviewed withdrawal %v", err)
	}
	in.RequestID = id("SELECT uuidv7()::text")
	next, err := repo.SubmitNomination(ctx, teacher, in)
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.FinishNomination(ctx, teacher, next.ID, false); err != nil {
		t.Fatal(err)
	}
	withdrawn, err := repo.ListNominations(ctx, teacher, false, school, "")
	if err != nil || len(withdrawn) != 2 || withdrawn[0].ID != next.ID || withdrawn[0].Status != "withdrawn" || withdrawn[0].FinishedAt == nil || withdrawn[0].FinishedAt.Before(withdrawn[0].CreatedAt) {
		t.Fatalf("withdrawal time not recorded: %+v %v", withdrawn, err)
	}
	t.Log("ACTUAL_NOMINATION_REVIEW_TIMESTAMPS")

	// A concurrent membership revocation serializes with the nomination's
	// scope locks. Once the revocation commits, no stale authorization writes.
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "UPDATE school_memberships SET status='revoked' WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='teacher'", school, teacher); err != nil {
		t.Fatal(err)
	}
	in.RequestID = id("SELECT uuidv7()::text")
	blocked := make(chan error, 1)
	go func() {
		local, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		_, e := repo.SubmitNomination(local, teacher, in)
		blocked <- e
	}()
	deadline := time.Now().Add(3 * time.Second)
	for {
		var waiting bool
		if err := db.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND wait_event_type='Lock' AND query LIKE '%JOIN teaching_assignments ta%')").Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("expected concurrent submission to wait for scope lock")
		}
		time.Sleep(10 * time.Millisecond)
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err = <-blocked; !errors.Is(err, rewards.ErrNominationForbidden) {
		t.Fatalf("concurrent revocation: %v", err)
	}
	if _, err := repo.SubmitNomination(ctx, teacher, in); !errors.Is(err, rewards.ErrNominationForbidden) {
		t.Fatalf("revoked teacher %v", err)
	}

	if items, err := repo.ListNominations(ctx, teacher, false, school, ""); err != nil || len(items) != 0 {
		t.Fatalf("revoked list %v count %d", err, len(items))
	}
	if got := id("SELECT count(*)::text FROM reward_accounts WHERE user_id=$1::uuid", student); got != "0" {
		t.Fatal("unexpected award account")
	}
}
