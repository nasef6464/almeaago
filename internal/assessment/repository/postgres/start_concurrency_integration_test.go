package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

func TestBatchStartConcurrencyPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL")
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
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var pupilA, pupilB, path, question, exam, assignment, school, liveSession, placement string
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	row := func(dst *string, sql string, args ...any) {
		t.Helper()
		if err := tx.QueryRow(ctx, sql, args...).Scan(dst); err != nil {
			t.Fatal(err)
		}
	}
	run := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	row(&pupilA, `INSERT INTO users(email,name,password_hash) VALUES('batch-a-'||uuidv7()||'@test.invalid','Batch A','unusable-fixture') RETURNING id::text`)
	row(&pupilB, `INSERT INTO users(email,name,password_hash) VALUES('batch-b-'||uuidv7()||'@test.invalid','Batch B','unusable-fixture') RETURNING id::text`)
	row(&school, `INSERT INTO schools(code,name) VALUES('batch-school-'||uuidv7(),'Batch school') RETURNING id::text`)
	run(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active'),($1::uuid,$3::uuid,'student','active')`, school, pupilA, pupilB)
	row(&path, `INSERT INTO paths(code,name) VALUES('batch-path-'||uuidv7(),'Batch path') RETURNING id::text`)
	row(&question, `INSERT INTO questions(question_code) VALUES('batch-question-'||uuidv7()) RETURNING id::text`)
	run(`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1::uuid,1,'mcq','1+1',0)`, question)
	run(`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'2'),($1::uuid,1,1,'3')`, question)
	row(&exam, `INSERT INTO assessments(assessment_code,owner_type,workflow_status,current_version,published_version,is_published)
		VALUES('batch-exam-'||uuidv7(),'platform','approved',1,1,true) RETURNING id::text`)
	run(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,assessment_kind,normal_mode,version_status,published_at,max_attempts)
		VALUES($1::uuid,1,'Batch exam',$2::uuid,'normal','exam','published',now(),1)`, exam, path)
	run(`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES($1::uuid,1,$2::uuid,1)`, exam, question)
	row(&assignment, `INSERT INTO assessment_assignments(assessment_id,assessment_version,school_id,created_by,targets_entire_school)
		VALUES($1::uuid,1,$2::uuid,$3::uuid,true) RETURNING id::text`, exam, school, pupilA)
	row(&liveSession, `INSERT INTO assessment_sessions(assessment_id,assessment_version,channel,session_code,status,created_by)
		VALUES($1::uuid,1,'live','batch-live-'||uuidv7(),'active',$2::uuid) RETURNING id::text`, exam, pupilA)
	row(&placement, `INSERT INTO assessment_learning_placements(assessment_id,assessment_version,slot,access_type,path_id,is_visible)
		VALUES($1::uuid,1,'tests','free',$2::uuid,true) RETURNING id::text`, exam, path)
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { // cleanup uses a fresh pool; testing cleanup runs after defers.
		dbc, err := pgxpool.New(context.Background(), dsn)
		if err != nil {
			t.Error(err)
			return
		}
		defer dbc.Close()
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		cleanup, err := dbc.Begin(cleanupCtx)
		if err != nil {
			t.Error(err)
			return
		}
		defer cleanup.Rollback(context.Background())
		for _, pair := range [][2]string{{"DELETE FROM assessment_attempts WHERE assessment_id=$1::uuid", exam}, {"DELETE FROM assessment_sessions WHERE assessment_id=$1::uuid", exam}, {"DELETE FROM assessment_learning_placements WHERE assessment_id=$1::uuid", exam}, {"DELETE FROM assessment_assignments WHERE id=$1::uuid", assignment}, {"DELETE FROM assessment_version_questions WHERE assessment_id=$1::uuid", exam}, {"DELETE FROM assessment_versions WHERE assessment_id=$1::uuid", exam}, {"DELETE FROM assessments WHERE id=$1::uuid", exam}, {"DELETE FROM question_options WHERE question_id=$1::uuid", question}, {"DELETE FROM question_versions WHERE question_id=$1::uuid", question}, {"DELETE FROM questions WHERE id=$1::uuid", question}, {"DELETE FROM paths WHERE id=$1::uuid", path}, {"DELETE FROM school_memberships WHERE school_id=$1::uuid", school}, {"DELETE FROM schools WHERE id=$1::uuid", school}, {"DELETE FROM users WHERE id=$1::uuid", pupilA}, {"DELETE FROM users WHERE id=$1::uuid", pupilB}} {
			if _, err := cleanup.Exec(cleanupCtx, pair[0], pair[1]); err != nil {
				t.Error(err)
				return
			}
		}
		if err := cleanup.Commit(cleanupCtx); err != nil {
			t.Error(err)
		}
	})
	repo := New(db, zeroScoreAudit{})
	for _, tc := range []struct {
		name, target, lock, predicate string
		start                         func(context.Context, string, string, string) (assessment.Attempt, error)
		wantConflicts                 int
		activeResume                  bool
	}{
		{"assigned", assignment, `SELECT id FROM assessment_assignments WHERE id=$1::uuid FOR SHARE`, "assignment_id IS NOT NULL", repo.StartAssigned, 0, true},
		{"direct", exam, `SELECT id FROM assessments WHERE id=$1::uuid FOR SHARE`, "assignment_id IS NULL AND session_id IS NULL AND placement_id IS NULL", repo.Start, 1, false},
		{"live", liveSession, `SELECT id FROM assessment_sessions WHERE id=$1::uuid FOR SHARE`, "session_id IS NOT NULL", repo.StartLive, 1, false},
		{"placement", placement, `SELECT id FROM assessment_learning_placements WHERE id=$1::uuid FOR SHARE`, "placement_id IS NOT NULL", repo.StartPlacement, 1, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			hold, err := db.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer hold.Rollback(context.Background())
			if _, err = hold.Exec(ctx, tc.lock, tc.target); err != nil {
				t.Fatal(err)
			}
			type result struct {
				value assessment.Attempt
				err   error
			}
			out := make(chan result, 4)
			runCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
			defer cancel()
			for i, student := range []string{pupilA, pupilA, pupilB, pupilB} {
				key := "batch:" + tc.name + ":" + student
				if i == 3 {
					key += ":different"
				}
				go func(student, key string) {
					a, e := tc.start(runCtx, student, tc.target, key)
					out <- result{a, e}
				}(student, key)
			}
			ids := map[string]string{}
			conflicts := 0
			for range 4 {
				got := <-out
				if errors.Is(got.err, assessment.ErrConflict) {
					if errors.Is(got.err, assessment.ErrAttemptBudgetExhausted) != (tc.name == "direct") {
						t.Fatalf("wrong conflict classification for %s: %v", tc.name, got.err)
					}
					conflicts++
					continue
				}
				if got.err != nil || got.value.ID == "" || got.value.AttemptNumber != 1 {
					t.Fatalf("start did not complete under a shared target lock: %v", got.err)
				}
				if old := ids[got.value.StudentID]; old != "" && old != got.value.ID {
					t.Fatal("same key did not return the same attempt")
				}
				ids[got.value.StudentID] = got.value.ID
			}
			if len(ids) != 2 || conflicts != tc.wantConflicts {
				t.Fatalf("want two students and %d different-key conflict(s); got %d/%d", tc.wantConflicts, len(ids), conflicts)
			}
			var count int
			if err := db.QueryRow(runCtx, "SELECT count(*) FROM assessment_attempts WHERE assessment_id=$1::uuid AND "+tc.predicate, exam).Scan(&count); err != nil || count != 2 {
				t.Fatalf("persisted attempts = %d, %v", count, err)
			}
			// A new key for the same student is an idempotent resume only on the
			// assigned route; direct, live and placement starts enforce the cap.
			exhausted, err := tc.start(runCtx, pupilA, tc.target, "batch:exhausted:"+tc.name+":"+exam)
			if tc.activeResume {
				if err != nil || exhausted.ID != ids[pupilA] || exhausted.AttemptNumber != 1 {
					t.Fatalf("active attempt should resume for a new key: %+v err=%v", exhausted, err)
				}
			} else if !errors.Is(err, assessment.ErrConflict) {
				t.Fatalf("attempt cap: got %v", err)
			} else if errors.Is(err, assessment.ErrAttemptBudgetExhausted) != (tc.name == "direct") {
				t.Fatalf("wrong conflict classification for %s: %v", tc.name, err)
			}
		})
	}
	if _, found, err := repo.FindDirectStart(ctx, pupilA, exam, "batch:assigned:"+pupilA); found || !errors.Is(err, assessment.ErrConflict) || errors.Is(err, assessment.ErrAttemptBudgetExhausted) {
		t.Fatalf("assigned key reused on direct route: found=%v err=%v", found, err)
	}
}
