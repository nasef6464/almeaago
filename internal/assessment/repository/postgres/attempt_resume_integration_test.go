package postgres

import (
	"context"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// Regression: starting again (new start key, e.g. after a reload) while an
// unexpired in-progress attempt exists must resume that attempt instead of
// creating a new one or failing on the attempt cap.
func TestStartResumesInProgressAttemptPostgres(t *testing.T) {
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
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, zeroScoreAudit{})

	type fixture struct {
		student, path, question, exam, assignment, placement string
	}
	var fixtures []fixture
	makeFixture := func(maxAttempts int) fixture {
		t.Helper()
		var f fixture
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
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
		row(&f.student, `INSERT INTO users(email,name,password_hash) VALUES('resume-'||uuidv7()||'@test.invalid','Resume pupil','unusable-fixture') RETURNING id::text`)
		row(&f.path, `INSERT INTO paths(code,name) VALUES('resume-path-'||uuidv7(),'Resume path') RETURNING id::text`)
		row(&f.question, `INSERT INTO questions(question_code) VALUES('resume-question-'||uuidv7()) RETURNING id::text`)
		run(`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1::uuid,1,'mcq','1+1',0)`, f.question)
		run(`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'2'),($1::uuid,1,1,'3')`, f.question)
		row(&f.exam, `INSERT INTO assessments(assessment_code,owner_type,workflow_status,current_version,published_version,is_published,is_visible)
			VALUES('resume-exam-'||uuidv7(),'platform','approved',1,1,true,true) RETURNING id::text`)
		run(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,assessment_kind,normal_mode,version_status,published_at,max_attempts,time_limit_seconds)
			VALUES($1::uuid,1,'Resume exam',$2::uuid,'normal','exam','published',now(),$3,3600)`, f.exam, f.path, maxAttempts)
		run(`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES($1::uuid,1,$2::uuid,1)`, f.exam, f.question)
		row(&f.assignment, `INSERT INTO assessment_assignments(assessment_id,assessment_version,created_by,max_attempts_override)
			VALUES($1::uuid,1,$2::uuid,1) RETURNING id::text`, f.exam, f.student)
		run(`INSERT INTO assessment_assignment_users(assignment_id,user_id) VALUES($1::uuid,$2::uuid)`, f.assignment, f.student)
		row(&f.placement, `INSERT INTO assessment_learning_placements(assessment_id,assessment_version,slot,path_id,is_visible)
			VALUES($1::uuid,1,'tests',$2::uuid,true) RETURNING id::text`, f.exam, f.path)
		if err := tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
		fixtures = append(fixtures, f)
		return f
	}
	t.Cleanup(func() {
		defer db.Close()
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		for _, f := range fixtures {
			tx, err := db.Begin(cleanupCtx)
			if err != nil {
				t.Errorf("cleanup begin: %v", err)
				continue
			}
			for _, stmt := range []struct {
				sql string
				arg string
			}{
				{`DELETE FROM assessment_answers WHERE assessment_id=$1::uuid`, f.exam},
				{`DELETE FROM assessment_results WHERE assessment_id=$1::uuid`, f.exam},
				{`DELETE FROM assessment_attempts WHERE assessment_id=$1::uuid`, f.exam},
				{`DELETE FROM assessment_assignment_users WHERE assignment_id=$1::uuid`, f.assignment},
				{`DELETE FROM assessment_assignments WHERE id=$1::uuid`, f.assignment},
				{`DELETE FROM assessment_learning_placements WHERE id=$1::uuid`, f.placement},
				{`DELETE FROM assessment_version_questions WHERE assessment_id=$1::uuid`, f.exam},
				{`DELETE FROM assessment_versions WHERE assessment_id=$1::uuid`, f.exam},
				{`DELETE FROM assessments WHERE id=$1::uuid`, f.exam},
				{`DELETE FROM question_options WHERE question_id=$1::uuid`, f.question},
				{`DELETE FROM question_versions WHERE question_id=$1::uuid`, f.question},
				{`DELETE FROM questions WHERE id=$1::uuid`, f.question},
				{`DELETE FROM paths WHERE id=$1::uuid`, f.path},
				{`DELETE FROM users WHERE id=$1::uuid`, f.student},
			} {
				if _, err := tx.Exec(cleanupCtx, stmt.sql, stmt.arg); err != nil {
					t.Errorf("cleanup %s: %v", stmt.sql, err)
				}
			}
			if err := tx.Commit(cleanupCtx); err != nil {
				t.Errorf("cleanup commit: %v", err)
			}
		}
	})
	attemptCount := func(exam string) int {
		t.Helper()
		var n int
		if err := db.QueryRow(ctx, `SELECT count(*) FROM assessment_attempts WHERE assessment_id=$1::uuid`, exam).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}

	t.Run("direct resumes with saved answers at cap", func(t *testing.T) {
		f := makeFixture(1)
		first, err := repo.Start(ctx, f.student, f.exam, "resume:direct:1:"+f.exam)
		if err != nil {
			t.Fatal(err)
		}
		zero := 0
		if _, err := repo.SaveAnswer(ctx, f.student, first.ID, f.question, assessment.AnswerWrite{SelectedOptionIndex: &zero}); err != nil {
			t.Fatal(err)
		}
		again, err := repo.Start(ctx, f.student, f.exam, "resume:direct:2:"+f.exam)
		if err != nil {
			t.Fatalf("second start must resume, got %v", err)
		}
		if again.ID != first.ID {
			t.Fatalf("resumed attempt %s, want %s", again.ID, first.ID)
		}
		if len(again.Answers) != 1 || again.Answers[0].SelectedOptionIndex == nil || *again.Answers[0].SelectedOptionIndex != 0 {
			t.Fatalf("saved answer lost on resume: %+v", again.Answers)
		}
		if n := attemptCount(f.exam); n != 1 {
			t.Fatalf("attempts persisted = %d, want 1", n)
		}
	})

	t.Run("assigned resumes at cap", func(t *testing.T) {
		f := makeFixture(3)
		first, err := repo.StartAssigned(ctx, f.student, f.assignment, "resume:assigned:1:"+f.exam)
		if err != nil {
			t.Fatal(err)
		}
		again, err := repo.StartAssigned(ctx, f.student, f.assignment, "resume:assigned:2:"+f.exam)
		if err != nil {
			t.Fatalf("second assigned start must resume, got %v", err)
		}
		if again.ID != first.ID || attemptCount(f.exam) != 1 {
			t.Fatalf("assigned resume created a new attempt: %s vs %s", again.ID, first.ID)
		}
	})

	t.Run("placement resumes at cap and under concurrency", func(t *testing.T) {
		f := makeFixture(1)
		first, err := repo.StartPlacement(ctx, f.student, f.placement, "resume:placement:1:"+f.exam)
		if err != nil {
			t.Fatal(err)
		}
		again, err := repo.StartPlacement(ctx, f.student, f.placement, "resume:placement:2:"+f.exam)
		if err != nil {
			t.Fatalf("second placement start must resume, got %v", err)
		}
		if again.ID != first.ID {
			t.Fatalf("placement resume created a new attempt: %s vs %s", again.ID, first.ID)
		}

		f2 := makeFixture(1)
		var wg sync.WaitGroup
		ids := make([]string, 2)
		errs := make([]error, 2)
		for i := range 2 {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				a, e := repo.StartPlacement(ctx, f2.student, f2.placement, "resume:placement:race:"+f2.exam+":"+string(rune('a'+i)))
				ids[i], errs[i] = a.ID, e
			}(i)
		}
		wg.Wait()
		if errs[0] != nil || errs[1] != nil || ids[0] == "" || ids[0] != ids[1] {
			t.Fatalf("concurrent placement starts: ids=%v errs=%v", ids, errs)
		}
		if n := attemptCount(f2.exam); n != 1 {
			t.Fatalf("concurrent placement attempts = %d, want 1", n)
		}
	})

	t.Run("expired attempt is not resumed", func(t *testing.T) {
		f := makeFixture(2)
		first, err := repo.Start(ctx, f.student, f.exam, "resume:expired:1:"+f.exam)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(ctx, `UPDATE assessment_attempts SET started_at=now()-interval '2 hours',expires_at=now()-interval '1 minute' WHERE id=$1::uuid`, first.ID); err != nil {
			t.Fatal(err)
		}
		second, err := repo.Start(ctx, f.student, f.exam, "resume:expired:2:"+f.exam)
		if err != nil {
			t.Fatal(err)
		}
		if second.ID == first.ID || second.AttemptNumber != 2 {
			t.Fatalf("expired attempt must not resume: %+v", second)
		}
		var status string
		if err := db.QueryRow(ctx, `SELECT status FROM assessment_attempts WHERE id=$1::uuid`, first.ID).Scan(&status); err != nil {
			t.Fatal(err)
		}
		if status != "expired" {
			t.Fatalf("timed-out attempt status = %s, want expired", status)
		}
	})

	t.Run("submitted attempt is not resumed", func(t *testing.T) {
		f := makeFixture(2)
		first, err := repo.Start(ctx, f.student, f.exam, "resume:submitted:1:"+f.exam)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := repo.Submit(ctx, f.student, first.ID, "resume:submitted:submit:"+f.exam); err != nil {
			t.Fatal(err)
		}
		second, err := repo.Start(ctx, f.student, f.exam, "resume:submitted:2:"+f.exam)
		if err != nil {
			t.Fatal(err)
		}
		if second.ID == first.ID || second.AttemptNumber != 2 {
			t.Fatalf("submitted attempt must not resume: %+v", second)
		}
	})
}
