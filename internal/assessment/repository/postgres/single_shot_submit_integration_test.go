package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learningpg "github.com/nasef6464/almeaago/internal/learning/repository/postgres"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// Opt-in, disposable PostgreSQL only: applies real migrations in an isolated schema.
func TestSingleShotSubmitPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable local PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := fmt.Sprintf("single_shot_submit_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer admin.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(files)
	for _, file := range files {
		sql, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(sql)); e != nil {
			t.Fatalf("migration %s: %v", filepath.Base(file), e)
		}
	}
	_, err = db.Exec(ctx, `
INSERT INTO users(id,email,name,password_hash) VALUES
 ('00000000-0000-0000-0000-000000000001','single-shot-owner@example.invalid','owner','test');
INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','SS-P','path');
INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','SS-S','subject');
INSERT INTO questions(id,question_code,path_id,subject_id) VALUES ('00000000-0000-0000-0000-000000000005','SS-Q','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ('00000000-0000-0000-0000-000000000005',1,'mcq','question',0);
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000005',1,0,'yes'),('00000000-0000-0000-0000-000000000005',1,1,'no');
INSERT INTO assessments(id,assessment_code) VALUES ('00000000-0000-0000-0000-000000000006','SS-ASSESS');
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at,max_attempts)
 VALUES ('00000000-0000-0000-0000-000000000006',1,'SS-ASSESS','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','normal','exam','published',now(),20);
UPDATE assessments SET workflow_status='approved',is_published=true,is_visible=true,published_version=1 WHERE id='00000000-0000-0000-0000-000000000006';
INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES ('00000000-0000-0000-0000-000000000006',1,'00000000-0000-0000-0000-000000000005',1);
`)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	repo := New(db, operationspg.NewAuditWriter())
	studentID := "00000000-0000-0000-0000-000000000001"
	req := assessment.SingleShotSubmissionRequest{
		SubmissionKey:    "single-shot-deterministic-key",
		Answers:          map[string]int{"00000000-0000-0000-0000-000000000005": 0},
		TimeSpentSeconds: 12,
		Source:           "test",
	}
	first, err := repo.SingleShotSubmit(ctx, studentID, "SS-ASSESS", req)
	if err != nil {
		t.Fatalf("single-shot submit: %v", err)
	}
	if first.Result.AttemptID == "" || first.Result.Score != 100 || first.Result.CorrectAnswers != 1 || first.Result.WrongAnswers != 0 || first.Result.Unanswered != 0 {
		t.Fatalf("unexpected first result: %+v", first)
	}
	retry, err := repo.SingleShotSubmit(ctx, studentID, "SS-ASSESS", req)
	if err != nil || retry.Result.AttemptID != first.Result.AttemptID || retry.Result.Score != 100 {
		t.Fatalf("idempotent replay failed: %+v %v", retry, err)
	}
	var status, submissionKey string
	var submittedAt *time.Time
	if err := db.QueryRow(ctx, `SELECT status,submission_key,submitted_at FROM assessment_attempts WHERE id=$1::uuid`, first.Result.AttemptID).Scan(&status, &submissionKey, &submittedAt); err != nil {
		t.Fatal(err)
	}
	if status != "submitted" || submissionKey != req.SubmissionKey || submittedAt == nil {
		t.Fatalf("attempt was not finalized: status=%q key=%q submittedAt=%v", status, submissionKey, submittedAt)
	}
	var results int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM assessment_results WHERE attempt_id=$1::uuid`, first.Result.AttemptID).Scan(&results); err != nil || results != 1 {
		t.Fatalf("result row count=%d err=%v", results, err)
	}
	var audits int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM audit_logs WHERE action='assessment.attempt.single_shot_submit' AND resource_id=$1`, first.Result.AttemptID).Scan(&audits); err != nil || audits != 1 {
		t.Fatalf("audit count=%d err=%v", audits, err)
	}
	t.Run("expired direct replay recovers failed learning handoff", func(t *testing.T) {
		const assessmentID = "00000000-0000-0000-0000-000000000006"
		const startKey = "expired-direct-start"
		const submitKey = "expired-direct-submit"
		actor := identity.User{ID: studentID, Roles: []identity.Role{identity.RoleStudent}}
		a, err := repo.Start(ctx, studentID, assessmentID, startKey)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `UPDATE assessment_attempts SET status='expired', started_at=now()-interval '2 minutes', expires_at=now()-interval '1 minute' WHERE id=$1`, a.ID); err != nil {
			t.Fatal(err)
		}
		sink := &failFirstDirectEvidence{next: learningapp.NewService(learningpg.New(db), nil)}
		service := assessmentapp.NewAttemptServiceWithLearning(repo, sink)
		if _, err = service.Submit(ctx, actor, a.ID, submitKey); err == nil {
			t.Fatal("expected interrupted learning handoff")
		}
		replay, found, err := repo.FindDirectStart(ctx, studentID, assessmentID, startKey)
		if err != nil || !found || replay.ID != a.ID || replay.Status != "submitted" {
			t.Fatalf("committed start replay: %+v found=%v err=%v", replay, found, err)
		}
		result, err := service.Submit(ctx, actor, replay.ID, submitKey)
		if err != nil || result.AttemptID != a.ID || sink.calls != 2 {
			t.Fatalf("handoff recovery result=%+v calls=%d err=%v", result, sink.calls, err)
		}
		var results, evidence int
		if err = db.QueryRow(ctx, `SELECT count(*) FROM assessment_results WHERE attempt_id=$1`, a.ID).Scan(&results); err != nil || results != 1 {
			t.Fatalf("result rows=%d err=%v", results, err)
		}
		if err = db.QueryRow(ctx, `SELECT count(*) FROM mastery_evidence WHERE source_attempt_id=$1`, a.ID).Scan(&evidence); err != nil || evidence != 1 {
			t.Fatalf("evidence rows=%d err=%v", evidence, err)
		}
	})
}

type failFirstDirectEvidence struct {
	next  assessmentapp.LearningEvidenceSink
	calls int
}

func (s *failFirstDirectEvidence) ApplyAssessmentSubmission(ctx context.Context, event assessment.SubmissionEvidence) error {
	s.calls++
	if s.calls == 1 {
		return errors.New("test interrupted learning handoff")
	}
	return s.next.ApplyAssessmentSubmission(ctx, event)
}
