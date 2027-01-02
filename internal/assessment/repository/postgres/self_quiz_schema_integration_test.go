package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learningpg "github.com/nasef6464/almeaago/internal/learning/repository/postgres"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	reportingpg "github.com/nasef6464/almeaago/internal/reporting/repository/postgres"
	reportinghttp "github.com/nasef6464/almeaago/internal/reporting/transport/http"
)

type selfQuizTestAuth struct{ user identity.User }

func (a selfQuizTestAuth) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{User: a.user}, nil
}
func (a selfQuizTestAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "test-csrf" {
		return errors.New("invalid csrf")
	}
	return nil
}

// Runs only against an explicitly supplied disposable local database. The
// full platform schema lives in a uniquely named schema, never in public.
func TestSelfQuizSchemaPreservesAttemptOwnershipAndMembership(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable local PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := fmt.Sprintf("self_quiz_test_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, e := admin.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE"); e != nil {
			t.Logf("cleanup: %v", e)
		}
	}()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	cfg.MaxConns = 4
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
	for _, name := range files {
		if strings.Compare(filepath.Base(name), "000052_") >= 0 {
			continue
		}
		sql, e := os.ReadFile(name)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(sql)); e != nil {
			t.Fatalf("apply %s: %v", filepath.Base(name), e)
		}
	}
	_, err = db.Exec(ctx, `
BEGIN;
INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-0000-0000-000000000101','preexisting@example.invalid','existing','test');
INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000102','PREPATH','path');
INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000103','00000000-0000-0000-0000-000000000102','PRESUB','subject');
INSERT INTO assessments(id,assessment_code) VALUES ('00000000-0000-0000-0000-000000000104','PREEXISTING');
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode) VALUES ('00000000-0000-0000-0000-000000000104',1,'preexisting','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000103','normal','exam');
INSERT INTO questions(id,question_code) VALUES ('00000000-0000-0000-0000-000000000105','PREQUESTION');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ('00000000-0000-0000-0000-000000000105',1,'mcq','before migration',0);
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000105',1,0,'yes');
INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES ('00000000-0000-0000-0000-000000000104',1,'00000000-0000-0000-0000-000000000105',1);
INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,attempt_number) VALUES ('00000000-0000-0000-0000-000000000106','00000000-0000-0000-0000-000000000104',1,'00000000-0000-0000-0000-000000000101',1);
INSERT INTO assessment_answers(attempt_id,assessment_id,assessment_version,question_id,question_version,selected_option_index) VALUES ('00000000-0000-0000-0000-000000000106','00000000-0000-0000-0000-000000000104',1,'00000000-0000-0000-0000-000000000105',1,0);
COMMIT;`)
	if err != nil {
		t.Fatalf("preexisting prepared attempt: %v", err)
	}
	up, err := os.ReadFile("../../../../migrations/000055_self_quiz_attempts.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(up)); err != nil {
		t.Fatalf("apply self quiz schema: %v", err)
	}
	var oldAnswer bool
	if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_answers WHERE attempt_id='00000000-0000-0000-0000-000000000106')`).Scan(&oldAnswer); err != nil || !oldAnswer {
		t.Fatalf("preexisting answer lost during upgrade: %v", err)
	}
	timingUp, err := os.ReadFile("../../../../migrations/000056_assessment_unanswered_time.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(timingUp)); err != nil {
		t.Fatalf("timing migration: %v", err)
	}
	aiUp, err := os.ReadFile("../../../../migrations/000057_ai_result_review_cache.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(aiUp)); err != nil {
		t.Fatalf("AI cache migration: %v", err)
	}
	// The taxonomy bootstrap used by the browser journey reads section data.
	// Migration 056 has no dependency on prepared-exam staging 055.
	sectionUp, err := os.ReadFile("../../../../migrations/000059_taxonomy_skill_sections.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(sectionUp)); err != nil {
		t.Fatalf("taxonomy skill sections migration: %v", err)
	}
	taxonomyUp, err := os.ReadFile("../../../../migrations/000064_question_version_taxonomy.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(taxonomyUp)); err != nil {
		t.Fatalf("question version taxonomy migration: %v", err)
	}
	if _, err = db.Exec(ctx, `UPDATE questions SET path_id='00000000-0000-0000-0000-000000000102',subject_id='00000000-0000-0000-0000-000000000103' WHERE id='00000000-0000-0000-0000-000000000105'`); err != nil {
		t.Fatal(err)
	}
	for _, file := range []string{"000075_question_collections", "000077_attempt_question_banks", "000078_smart_question_collections", "000083_rewards_ledger_foundation", "000084_rewards_rw2_achievements", "000085_rewards_rw1_hardening", "000086_rewards_rw1_rw2_reliability", "000092_question_collection_lifecycle", "000094_question_publication_continuity", "000096_prepared_attempt_question_versions", "000100_practice_feedback_mode"} {
		sql, e := os.ReadFile("../../../../migrations/" + file + ".up.sql")
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(sql)); e != nil {
			t.Fatalf("apply %s: %v", file, e)
		}
	}
	_, err = db.Exec(ctx, `
INSERT INTO question_collections(id,path_id,subject_id,name,color,show_exams) VALUES
 ('00000000-0000-0000-0000-000000000107','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000103','أزرق','blue',true),
 ('00000000-0000-0000-0000-000000000108','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000103','مخفي','red',false);
INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id) SELECT id,
 '00000000-0000-0000-0000-000000000105',path_id,subject_id FROM question_collections;
`)
	if err != nil {
		t.Fatal(err)
	}
	preparedRepo := New(db, operationspg.NewAuditWriter())
	if _, err = db.Exec(ctx, `UPDATE assessment_attempts SET started_at=now()-interval '30 seconds' WHERE id='00000000-0000-0000-0000-000000000106'`); err != nil {
		t.Fatal(err)
	}
	preparedActor := identity.User{ID: "00000000-0000-0000-0000-000000000101", Roles: []identity.Role{identity.RoleStudent}}
	preparedService := assessmentapp.NewAttemptService(preparedRepo)
	if _, err = preparedRepo.RecordQuestionTime(ctx, "00000000-0000-0000-0000-000000000002", "00000000-0000-0000-0000-000000000106", "00000000-0000-0000-0000-000000000105", 17); err == nil {
		t.Fatal("other student recorded time")
	}
	if _, err = preparedRepo.RecordQuestionTime(ctx, preparedActor.ID, "00000000-0000-0000-0000-000000000106", "00000000-0000-0000-0000-000000000105", 17); err != nil {
		t.Fatalf("record prepared time: %v", err)
	}
	beforeBlank, err := preparedRepo.GetAttempt(ctx, "00000000-0000-0000-0000-000000000106")
	if err != nil || len(beforeBlank.Answers) != 1 || beforeBlank.Answers[0].SelectedOptionIndex == nil || *beforeBlank.Answers[0].SelectedOptionIndex != 0 || beforeBlank.Answers[0].TimeSpentSeconds != 17 {
		t.Fatalf("time write changed prepared answer: %+v %v", beforeBlank.Answers, err)
	}
	if len(beforeBlank.Questions) != 1 || len(beforeBlank.Questions[0].Banks) != 1 || beforeBlank.Questions[0].Banks[0].Name != "أزرق" {
		t.Fatalf("prepared questions did not respect exam bank visibility: %+v", beforeBlank.Questions)
	}
	if _, err = db.Exec(ctx, `UPDATE subjects SET presentation='{"isVisible":false}' WHERE id='00000000-0000-0000-0000-000000000103'`); err != nil {
		t.Fatal(err)
	}
	suppressed, err := preparedRepo.GetAttempt(ctx, beforeBlank.ID)
	if err != nil || len(suppressed.Questions) != 1 || len(suppressed.Questions[0].Banks) != 0 {
		t.Fatalf("hiding the subject should suppress badges, not change the version: %+v %v", suppressed.Questions, err)
	}
	if _, err = db.Exec(ctx, `UPDATE subjects SET presentation='{}' WHERE id='00000000-0000-0000-0000-000000000103'`); err != nil {
		t.Fatal(err)
	}
	blank, err := preparedService.Save(ctx, preparedActor, "00000000-0000-0000-0000-000000000106", "00000000-0000-0000-0000-000000000105", assessment.AnswerWrite{TimeSpentSeconds: 17, MarkedForReview: true})
	if err != nil || len(blank.Answers) != 1 || blank.Answers[0].SelectedOptionIndex != nil || blank.Answers[0].TimeSpentSeconds != 17 {
		t.Fatalf("prepared unanswered time: %+v %v", blank.Answers, err)
	}
	capped, err := preparedRepo.RecordQuestionTime(ctx, preparedActor.ID, "00000000-0000-0000-0000-000000000106", "00000000-0000-0000-0000-000000000105", 86400)
	var wallSeconds int
	if scanErr := db.QueryRow(ctx, `SELECT EXTRACT(EPOCH FROM clock_timestamp()-started_at)::int FROM assessment_attempts WHERE id='00000000-0000-0000-0000-000000000106'`).Scan(&wallSeconds); scanErr != nil {
		t.Fatal(scanErr)
	}
	if err != nil || capped < 17 || capped > wallSeconds {
		t.Fatalf("unanswered time exceeded elapsed server time: %d %v", capped, err)
	}
	preparedResult, err := preparedService.Submit(ctx, preparedActor, "00000000-0000-0000-0000-000000000106", "prepared-blank")
	if err != nil || preparedResult.Unanswered != 1 || preparedResult.CorrectAnswers != 0 {
		t.Fatalf("prepared unanswered result: %+v %v", preparedResult, err)
	}
	preparedEvidence, err := preparedRepo.LearningSubmissionEvidence(ctx, preparedActor.ID, "00000000-0000-0000-0000-000000000106")
	if err != nil || len(preparedEvidence.Questions) != 1 || preparedEvidence.Questions[0].Answered {
		t.Fatalf("prepared unanswered evidence: %+v %v", preparedEvidence, err)
	}
	timingDown, err := os.ReadFile("../../../../migrations/000056_assessment_unanswered_time.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	timingBody := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(string(timingDown)), "BEGIN;")), "COMMIT;"))
	timingTx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = timingTx.Exec(ctx, timingBody); err == nil {
		_ = timingTx.Rollback(ctx)
		t.Fatal("timing downgrade discarded unanswered data")
	}
	_ = timingTx.Rollback(ctx)
	if _, err = db.Exec(ctx, `DELETE FROM assessment_results WHERE attempt_id='00000000-0000-0000-0000-000000000106'; UPDATE assessment_attempts SET status='in_progress',submission_key=NULL,submitted_at=NULL WHERE id='00000000-0000-0000-0000-000000000106'; UPDATE assessment_answers SET selected_option_index=0,time_spent_seconds=0,marked_for_review=false,is_correct=NULL,scored_at=NULL WHERE attempt_id='00000000-0000-0000-0000-000000000106'`); err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(ctx, `
INSERT INTO users(id,email,name,password_hash) VALUES
 ('00000000-0000-0000-0000-000000000001','owner@example.invalid','owner','test'),
 ('00000000-0000-0000-0000-000000000002','other@example.invalid','other','test');
INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','P','path');
INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','S','subject');
BEGIN;
INSERT INTO questions(id,question_code) VALUES ('00000000-0000-0000-0000-000000000005','Q1'),('00000000-0000-0000-0000-000000000006','Q2');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES
 ('00000000-0000-0000-0000-000000000005',1,'mcq','first',0),('00000000-0000-0000-0000-000000000006',1,'mcq','second',0);
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES
 ('00000000-0000-0000-0000-000000000005',1,0,'yes'),('00000000-0000-0000-0000-000000000006',1,0,'yes');
COMMIT;
INSERT INTO assessment_attempts(id,student_id,attempt_kind,attempt_number) VALUES ('00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000001','self',1);
INSERT INTO self_quiz_settings(attempt_id,attempt_kind,evidence_type,question_count,time_limit_minutes,request_fingerprint) VALUES ('00000000-0000-0000-0000-000000000007','self','recheck',1,5,'fingerprint');
INSERT INTO self_quiz_questions(attempt_id,attempt_kind,question_id,question_version,path_id,subject_id,sort_order) VALUES ('00000000-0000-0000-0000-000000000007','self','00000000-0000-0000-0000-000000000005',1,'00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004',1);`)
	if err != nil {
		t.Fatalf("self setup: %v", err)
	}
	if _, err = db.Exec(ctx, `UPDATE questions SET path_id='00000000-0000-0000-0000-000000000003',subject_id='00000000-0000-0000-0000-000000000004',workflow_status='approved' WHERE id='00000000-0000-0000-0000-000000000005'`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE question_versions SET video_url='https://example.invalid/solution' WHERE question_id='00000000-0000-0000-0000-000000000005' AND version=1`); err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(ctx, `INSERT INTO skills(id,subject_id,code,name,kind) VALUES
 ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000004','K1','first skill','main'),
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000004','K2','second skill','main');
INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES
 ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000010','main'),
 ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000011','secondary');`)
	if err != nil {
		t.Fatal(err)
	}
	t.Run("admin ATA preview from canonical pins", func(t *testing.T) { verifyATAPreviewHTTPPostgres(t, ctx, db) })
	// Draft source quotas are checked with real membership rows, not trusted
	// client allocation. Roll back this fixture to leave other cases unchanged.
	t.Run("bank mix needs a unique allocation", func(t *testing.T) {
		tx, e := db.Begin(ctx)
		if e != nil {
			t.Fatal(e)
		}
		defer tx.Rollback(ctx)
		const path = "00000000-0000-0000-0000-000000000003"
		const subject = "00000000-0000-0000-0000-000000000004"
		const firstBank = "00000000-0000-0000-0000-000000000131"
		const secondBank = "00000000-0000-0000-0000-000000000132"
		ids := []string{"00000000-0000-0000-0000-000000000005", "00000000-0000-0000-0000-000000000006", "00000000-0000-0000-0000-000000000133", "00000000-0000-0000-0000-000000000134"}
		if _, e = tx.Exec(ctx, `WITH seeded AS (
          INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES
          ($1::uuid,'MIX3',$3::uuid,$4::uuid,'approved'),
          ($2::uuid,'MIX4',$3::uuid,$4::uuid,'approved') RETURNING id
        ) INSERT INTO question_versions(question_id,version,question_type,text_content) SELECT id,1,'mcq','mix' FROM seeded`, ids[2], ids[3], path, subject); e != nil {
			t.Fatal(e)
		}
		if _, e = tx.Exec(ctx, `UPDATE questions SET path_id=$1::uuid,subject_id=$2::uuid,workflow_status='approved' WHERE id=$3::uuid`, path, subject, ids[1]); e != nil {
			t.Fatal(e)
		}
		if _, e = tx.Exec(ctx, `INSERT INTO question_collections(id,path_id,subject_id,name,color) VALUES
          ($1::uuid,$3::uuid,$4::uuid,'blue','blue'),($2::uuid,$3::uuid,$4::uuid,'green','green')`, firstBank, secondBank, path, subject); e != nil {
			t.Fatal(e)
		}
		if _, e = tx.Exec(ctx, `INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id)
          SELECT $1::uuid,id,$3::uuid,$4::uuid FROM unnest($5::uuid[]) AS selected(id)
          UNION ALL SELECT $2::uuid,($5::uuid[])[1],$3::uuid,$4::uuid`, firstBank, secondBank, path, subject, ids); e != nil {
			t.Fatal(e)
		}
		draft := assessment.Write{OwnerType: assessment.OwnerPlatform, Version: assessment.Version{PathID: path, SubjectID: subject}}
		for _, id := range ids {
			draft.Questions = append(draft.Questions, assessment.QuestionPlacement{QuestionID: id, QuestionVersion: 1})
		}
		plan := func(a, b int) json.RawMessage {
			out, err := json.Marshal(map[string]any{"questionBankCollectionIds": []string{firstBank, secondBank}, "questionBankMix": assessment.CollectionMix{Count: 4, Weights: []assessment.CollectionWeight{{BankID: firstBank, Percent: a}, {BankID: secondBank, Percent: b}}}})
			if err != nil {
				t.Fatal(err)
			}
			return out
		}
		draft.Version.Presentation = plan(75, 25)
		if e = validateAssessmentCollectionSource(ctx, tx, draft); e != nil {
			t.Fatalf("expected feasible overlap: %v", e)
		}
		if _, e = tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES ($1,2,'mcq','pending mix replacement')`, ids[0]); e != nil {
			t.Fatal(e)
		}
		if _, e = tx.Exec(ctx, `INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES ($1,1,$2,$3)`, ids[0], path, subject); e != nil {
			t.Fatal(e)
		}
		if _, e = tx.Exec(ctx, `UPDATE questions SET current_version=2,published_version=1,workflow_status='pending_review' WHERE id=$1`, ids[0]); e != nil {
			t.Fatal(e)
		}
		if e = validateAssessmentCollectionSource(ctx, tx, draft); e != nil {
			t.Fatalf("bank mix must accept a pinned released question during revision review: %v", e)
		}
		draft.Questions[0].QuestionVersion = 2
		if e = validateAssessmentCollectionSource(ctx, tx, draft); !errors.Is(e, assessment.ErrInvalidCollectionSource) {
			t.Fatalf("bank mix accepted a pending replacement: %v", e)
		}
		draft.Questions[0].QuestionVersion = 1
		draft.Version.Presentation = plan(50, 50)
		if e = validateAssessmentCollectionSource(ctx, tx, draft); !errors.Is(e, assessment.ErrInvalidCollectionSource) {
			t.Fatalf("infeasible quotas accepted: %v", e)
		}
	})
	// The optional full browser journey runs before these fixtures are submitted.
	// Keep their deadlines independent of a slow local browser startup.
	input := assessment.SelfQuizInput{PathID: "00000000-0000-0000-0000-000000000003", SubjectID: "00000000-0000-0000-0000-000000000004", QuestionType: "all", EvidenceType: "assessment", QuestionCount: 1, TimeLimitMinutes: 30, StartKey: "self-snapshot-key"}
	chosen := []assessment.EligibleSelfQuizQuestion{{ID: "00000000-0000-0000-0000-000000000005", Version: 1, PathID: input.PathID, SubjectID: input.SubjectID}}
	snapshotRepo := New(db, operationspg.NewAuditWriter())
	snapshotID, err := snapshotRepo.CreateSelfQuizSnapshot(ctx, "00000000-0000-0000-0000-000000000001", input, chosen)
	if err != nil || snapshotID == "" {
		t.Fatalf("create snapshot: %q %v", snapshotID, err)
	}
	learnerAttempt, err := snapshotRepo.GetAttempt(ctx, snapshotID)
	if err != nil || learnerAttempt.StudentID != "00000000-0000-0000-0000-000000000001" || learnerAttempt.ServerTime == nil || learnerAttempt.TotalQuestions != 1 || len(learnerAttempt.Questions) != 1 || learnerAttempt.Questions[0].Version != 1 || len(learnerAttempt.Questions[0].Options) != 1 {
		t.Fatalf("self attempt learner view: %+v %v", learnerAttempt, err)
	}
	if len(learnerAttempt.Questions[0].Banks) != 0 {
		t.Fatal("unfiltered self attempt inherited labels")
	}
	const skillBank = "00000000-0000-0000-0000-000000000111"
	const trainingBank = "00000000-0000-0000-0000-000000000112"
	if _, err = db.Exec(ctx, `
INSERT INTO question_collections(id,path_id,subject_id,name,color,show_practice,show_skills) VALUES
 ($1::uuid,$3::uuid,$4::uuid,'مهارات','blue',false,true),
 ($2::uuid,$3::uuid,$4::uuid,'تدريب','red',true,false)
`, skillBank, trainingBank, input.PathID, input.SubjectID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id)
SELECT id,$3::uuid,path_id,subject_id FROM question_collections WHERE id IN ($1::uuid,$2::uuid)
`, skillBank, trainingBank, chosen[0].ID); err != nil {
		t.Fatal(err)
	}
	// Substitute automatic selection for the skill bank's manual membership.
	if _, err = db.Exec(ctx, `UPDATE question_versions SET source_year=2020 WHERE question_id=$1::uuid AND version=1`, chosen[0].ID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE question_collections SET rule_year=2020 WHERE id=$1::uuid`, skillBank); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `DELETE FROM question_collection_members WHERE collection_id=$1::uuid`, skillBank); err != nil {
		t.Fatal(err)
	}
	scoped := input
	scoped.CollectionID, scoped.CollectionSurface = skillBank, "skills"
	scoped.SkillIDs = []string{"00000000-0000-0000-0000-000000000010"}
	scoped.StartKey = "skill-bank-labels"
	candidates, err := snapshotRepo.ListSelfQuizCandidates(ctx, scoped, []assessment.SelfQuizSkillScope{{ID: scoped.SkillIDs[0], PathID: scoped.PathID, SubjectID: scoped.SubjectID, Active: true}})
	if err != nil || len(candidates) != 1 || candidates[0].ID != chosen[0].ID {
		t.Fatalf("smart practice candidates: %+v %v", candidates, err)
	}
	bankedID, err := snapshotRepo.CreateSelfQuizSnapshot(ctx, learnerAttempt.StudentID, scoped, chosen)
	if err != nil {
		t.Fatal(err)
	}
	banked, err := snapshotRepo.GetAttempt(ctx, bankedID)
	if err != nil || len(banked.Questions) != 1 || len(banked.Questions[0].Banks) != 1 || banked.Questions[0].Banks[0].ID != skillBank {
		t.Fatalf("self question labels must use the frozen skills surface: %+v %v", banked.Questions, err)
	}
	badgeHTTP := func(student string) *httptest.ResponseRecorder {
		t.Helper()
		auth := selfQuizTestAuth{user: identity.User{ID: student, Roles: []identity.Role{identity.RoleStudent}}}
		res := httptest.NewRecorder()
		assessmenthttp.NewAttempts(assessmentapp.NewAttemptService(snapshotRepo), auth).ServeHTTP(res,
			httptest.NewRequest(http.MethodGet, "/"+bankedID, nil))
		return res
	}
	if res := badgeHTTP(learnerAttempt.StudentID); res.Code != http.StatusOK ||
		!strings.Contains(res.Body.String(), skillBank) || strings.Contains(res.Body.String(), trainingBank) ||
		strings.Contains(res.Body.String(), "correctOption") {
		t.Fatalf("unexpected learner badge response %d: %s", res.Code, res.Body)
	}
	if res := badgeHTTP("00000000-0000-0000-0000-000000000002"); res.Code == http.StatusOK ||
		strings.Contains(res.Body.String(), skillBank) {
		t.Fatalf("other student saw bank metadata %d: %s", res.Code, res.Body)
	}
	if _, err = db.Exec(ctx, `INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id,is_excluded)
    VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,true)`, skillBank, chosen[0].ID, input.PathID, input.SubjectID); err != nil {
		t.Fatal(err)
	}
	scoped.StartKey = "stale-rule-selection"
	if _, err = snapshotRepo.CreateSelfQuizSnapshot(ctx, learnerAttempt.StudentID, scoped, chosen); !errors.Is(err, assessment.ErrNoSelfQuizQuestions) {
		t.Fatalf("snapshot accepted a stale candidate excluded by staff: %v", err)
	}
	if _, err = db.Exec(ctx, `DELETE FROM question_collection_members WHERE collection_id=$1::uuid`, skillBank); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE question_collections SET name='المهارات الأوسع',show_skills=false WHERE id=$1::uuid`, skillBank); err != nil {
		t.Fatal(err)
	}
	banked, err = snapshotRepo.GetAttempt(ctx, bankedID)
	if err != nil || len(banked.Questions) != 1 || len(banked.Questions[0].Banks) != 0 {
		t.Fatalf("bank hidden after start must not remove the saved question: %+v %v", banked.Questions, err)
	}
	if _, err = db.Exec(ctx, `UPDATE question_collections SET rule_year=NULL WHERE id=$1::uuid`, skillBank); err != nil {
		t.Fatal(err)
	}
	// Keep legacy downgrade assertions below isolated from this additional attempt.
	badgeTx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"self_quiz_question_skills", "self_quiz_target_skills", "self_quiz_questions", "self_quiz_settings", "assessment_attempts"} {
		key := "attempt_id"
		if table == "assessment_attempts" {
			key = "id"
		}
		if _, err = badgeTx.Exec(ctx, "DELETE FROM "+table+" WHERE "+key+"=$1::uuid", bankedID); err != nil {
			_ = badgeTx.Rollback(ctx)
			t.Fatal(err)
		}
	}
	if err = badgeTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	payload, err := json.Marshal(learnerAttempt)
	if err != nil || strings.Contains(string(payload), "correctOption") || strings.Contains(string(payload), "explanation") || strings.Contains(string(payload), "example.invalid/solution") {
		t.Fatalf("learner payload leaked answers: %s %v", payload, err)
	}
	answer := 0
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000002", snapshotID, chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &answer}); err == nil {
		t.Fatal("other student saved an answer")
	}
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, "00000000-0000-0000-0000-000000000006", assessment.AnswerWrite{SelectedOptionIndex: &answer}); err == nil {
		t.Fatal("question outside snapshot accepted")
	}
	invalidOption := 4
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &invalidOption}); !errors.Is(err, assessment.ErrInvalidAnswer) {
		t.Fatalf("invalid option accepted: %v", err)
	}
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, chosen[0].ID, assessment.AnswerWrite{TextAnswer: "unscorable"}); !errors.Is(err, assessment.ErrInvalidAnswer) {
		t.Fatalf("unscorable text accepted: %v", err)
	}
	saved, err := snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &answer})
	if err != nil || len(saved.Answers) != 1 || saved.Answers[0].QuestionID != chosen[0].ID {
		t.Fatalf("self answer not saved: %+v %v", saved.Answers, err)
	}
	if _, err = snapshotRepo.RecordQuestionTime(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, chosen[0].ID, 1); err != nil {
		t.Fatalf("record self time: %v", err)
	}
	stillSaved, err := snapshotRepo.GetAttempt(ctx, snapshotID)
	if err != nil || len(stillSaved.Answers) != 1 || stillSaved.Answers[0].SelectedOptionIndex == nil || *stillSaved.Answers[0].SelectedOptionIndex != answer {
		t.Fatalf("time write changed self answer: %+v %v", stillSaved.Answers, err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ($1::uuid,1,1,'other')`, chosen[0].ID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE assessment_attempts SET started_at=now()-interval '30 seconds' WHERE id=$1::uuid`, snapshotID); err != nil {
		t.Fatal(err)
	}
	concurrentWrites := make(chan error, 2)
	go func() {
		_, e := snapshotRepo.RecordQuestionTime(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, chosen[0].ID, 10)
		concurrentWrites <- e
	}()
	go func() {
		choice := 1
		_, e := snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &choice})
		concurrentWrites <- e
	}()
	if e := <-concurrentWrites; e != nil {
		t.Fatalf("concurrent time: %v", e)
	}
	if e := <-concurrentWrites; e != nil {
		t.Fatalf("concurrent answer: %v", e)
	}
	concurrentAttempt, err := snapshotRepo.GetAttempt(ctx, snapshotID)
	if err != nil || len(concurrentAttempt.Answers) != 1 || concurrentAttempt.Answers[0].SelectedOptionIndex == nil || *concurrentAttempt.Answers[0].SelectedOptionIndex != 1 || concurrentAttempt.Answers[0].TimeSpentSeconds < 10 {
		t.Fatalf("concurrent time lost answer: %+v %v", concurrentAttempt.Answers, err)
	}
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &answer}); err != nil {
		t.Fatal(err)
	}
	const sectionID = "00000000-0000-0000-0000-000000009001"
	if _, err = db.Exec(ctx, `INSERT INTO taxonomy_skill_sections(id,subject_id,name) VALUES ('00000000-0000-0000-0000-000000009001','00000000-0000-0000-0000-000000000004','first section');
		UPDATE skills SET section_id='00000000-0000-0000-0000-000000009001' WHERE id='00000000-0000-0000-0000-000000000010';
		UPDATE questions SET section_id='00000000-0000-0000-0000-000000009001' WHERE id='00000000-0000-0000-0000-000000000005'`); err != nil {
		t.Fatal(err)
	}
	liveInput := input
	liveInput.StartKey = "self-application-start"
	// The optional browser journey can take several minutes on a busy host.
	liveInput.TimeLimitMinutes = 30
	liveInput.SkillIDs = []string{"00000000-0000-0000-0000-000000000010"}
	liveInput.EvidenceType = "remediation"
	liveInput.SectionID = sectionID
	actor := identity.User{ID: "00000000-0000-0000-0000-000000000001", Roles: []identity.Role{identity.RoleStudent}}
	selfService := assessmentapp.NewSelfQuizService(snapshotRepo)
	liveAttempt, err := selfService.Start(ctx, actor, liveInput)
	if err != nil || len(liveAttempt.Questions) != 1 || liveAttempt.Questions[0].ID != chosen[0].ID {
		t.Fatalf("self application start: %+v %v", liveAttempt, err)
	}
	var storedSection string
	if err = db.QueryRow(ctx, `SELECT section_id::text FROM self_quiz_settings WHERE attempt_id=$1::uuid`, liveAttempt.ID).Scan(&storedSection); err != nil || storedSection != sectionID {
		t.Fatalf("section snapshot %q %v", storedSection, err)
	}
	if _, err = db.Exec(ctx, `UPDATE taxonomy_skill_sections SET status='archived' WHERE id=$1::uuid`, sectionID); err != nil {
		t.Fatal(err)
	}
	liveRetry, err := selfService.Start(ctx, actor, liveInput)
	if err != nil || liveRetry.ID != liveAttempt.ID {
		t.Fatalf("self application retry: %+v %v", liveRetry, err)
	}
	if _, err = db.Exec(ctx, `UPDATE taxonomy_skill_sections SET status='active' WHERE id=$1::uuid`, sectionID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE questions SET section_id=NULL WHERE id='00000000-0000-0000-0000-000000000005'`); err != nil {
		t.Fatal(err)
	}
	staleInput := liveInput
	staleInput.StartKey = "self-section-stale"
	if _, err = snapshotRepo.CreateSelfQuizSnapshot(ctx, actor.ID, staleInput, chosen); err == nil {
		t.Fatal("snapshot accepted a question moved outside the section")
	}
	if _, err = db.Exec(ctx, `UPDATE questions SET section_id=$1::uuid WHERE id='00000000-0000-0000-0000-000000000005'`, sectionID); err != nil {
		t.Fatal(err)
	}
	resumed, err := selfService.Resume(ctx, actor)
	if err != nil || resumed.ID != liveAttempt.ID {
		t.Fatalf("resume latest self attempt: %+v %v", resumed, err)
	}
	otherActor := identity.User{ID: "00000000-0000-0000-0000-000000000002", Roles: []identity.Role{identity.RoleStudent}}
	if _, err = selfService.Resume(ctx, otherActor); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("other student found attempt: %v", err)
	}
	wrongInput := input
	wrongInput.StartKey = "self-wrong-skill"
	wrongID, err := snapshotRepo.CreateSelfQuizSnapshot(ctx, actor.ID, wrongInput, chosen)
	if err != nil {
		t.Fatalf("create wrong-skill attempt: %v", err)
	}
	runSelfQuizLiveBrowser(t, ctx, db)
	if _, err = db.Exec(ctx, `DELETE FROM question_skill_links WHERE question_id='00000000-0000-0000-0000-000000000005'`); err != nil {
		t.Fatal(err)
	}
	var skillCount int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM self_quiz_question_skills WHERE attempt_id=$1::uuid`, snapshotID).Scan(&skillCount); err != nil || skillCount != 2 {
		t.Fatalf("question skills did not remain frozen: %d %v", skillCount, err)
	}
	learnerSink := learningapp.NewService(learningpg.New(db), nil)
	attemptService := assessmentapp.NewAttemptServiceWithLearning(snapshotRepo, learnerSink)
	wrongChoice := 1
	if _, err = attemptService.Save(ctx, actor, wrongID, chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &wrongChoice}); err != nil {
		t.Fatal(err)
	}
	if _, err = attemptService.Submit(ctx, actor, wrongID, "wrong-submit"); err != nil {
		t.Fatal(err)
	}
	wrongDetail, err := attemptService.ResultDetail(ctx, actor, wrongID)
	if err != nil || wrongDetail.SkillAnalysis == nil || !wrongDetail.SkillAnalysis.Complete || len(wrongDetail.SkillAnalysis.Items) != 2 {
		t.Fatalf("wrong skill analysis: %+v %v", wrongDetail.SkillAnalysis, err)
	}
	for _, skill := range wrongDetail.SkillAnalysis.Items {
		if skill.Status != "insufficient" || skill.CorrectCount != 0 || skill.AnsweredCount != 1 || skill.AnsweredAccuracy == nil || *skill.AnsweredAccuracy != 0 {
			t.Fatalf("one wrong answer must not diagnose weak skill: %+v", skill)
		}
	}
	handler := assessmenthttp.NewAttempts(attemptService, selfQuizTestAuth{user: actor}, selfService)
	call := func(method, path string, input any, csrf string) *httptest.ResponseRecorder {
		body, e := json.Marshal(input)
		if e != nil {
			t.Fatal(e)
		}
		request := httptest.NewRequest(method, path, strings.NewReader(string(body)))
		request.Header.Set("X-CSRF-Token", csrf)
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		return response
	}
	if response := call(http.MethodPost, "/self", liveInput, ""); response.Code != http.StatusForbidden {
		t.Fatalf("self start csrf: %d", response.Code)
	}
	if response := call(http.MethodPost, "/self", liveInput, "test-csrf"); response.Code != http.StatusOK || !strings.Contains(response.Body.String(), liveAttempt.ID) {
		t.Fatalf("self HTTP retry: %d %s", response.Code, response.Body.String())
	}
	if response := call(http.MethodPut, "/"+liveAttempt.ID+"/answers/"+chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &answer}, "test-csrf"); response.Code != http.StatusOK {
		t.Fatalf("self HTTP save: %d %s", response.Code, response.Body.String())
	}
	timePath := "/" + liveAttempt.ID + "/questions/" + chosen[0].ID + "/time"
	if response := call(http.MethodPut, timePath, map[string]int{"timeSpentSeconds": 1}, ""); response.Code != http.StatusForbidden {
		t.Fatalf("self time csrf: %d", response.Code)
	}
	if response := call(http.MethodPut, timePath, map[string]int{"timeSpentSeconds": 1}, "test-csrf"); response.Code != http.StatusOK {
		t.Fatalf("self time HTTP: %d %s", response.Code, response.Body.String())
	}
	if response := call(http.MethodPut, timePath, map[string]int{"timeSpentSeconds": -1}, "test-csrf"); response.Code != http.StatusBadRequest {
		t.Fatalf("negative time HTTP: %d", response.Code)
	}
	otherHandler := assessmenthttp.NewAttempts(attemptService, selfQuizTestAuth{user: identity.User{ID: "00000000-0000-0000-0000-000000000002", Roles: []identity.Role{identity.RoleStudent}}}, selfService)
	otherRequest := httptest.NewRequest(http.MethodPut, timePath, strings.NewReader(`{"timeSpentSeconds":1}`))
	otherRequest.Header.Set("X-CSRF-Token", "test-csrf")
	otherResponse := httptest.NewRecorder()
	otherHandler.ServeHTTP(otherResponse, otherRequest)
	if otherResponse.Code != http.StatusNotFound {
		t.Fatalf("other student time HTTP: %d %s", otherResponse.Code, otherResponse.Body.String())
	}
	for i := 0; i < 2; i++ {
		if response := call(http.MethodPost, "/"+liveAttempt.ID+"/submit", map[string]string{"submissionKey": "application-submit"}, "test-csrf"); response.Code != http.StatusOK {
			t.Fatalf("self HTTP submit: %d %s", response.Code, response.Body.String())
		}
	}
	liveDetail, err := attemptService.ResultDetail(ctx, actor, liveAttempt.ID)
	if err != nil || liveDetail.SkillAnalysis == nil || !liveDetail.SkillAnalysis.Complete || len(liveDetail.SkillAnalysis.Items) != 2 {
		t.Fatalf("self application analysis: %+v %v", liveDetail.SkillAnalysis, err)
	}
	retryID, err := snapshotRepo.CreateSelfQuizSnapshot(ctx, "00000000-0000-0000-0000-000000000001", input, nil)
	if err != nil || retryID != snapshotID {
		t.Fatalf("idempotent retry: %q %v", retryID, err)
	}
	if _, err = snapshotRepo.CreateSelfQuizSnapshot(ctx, "00000000-0000-0000-0000-000000000002", input, chosen); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("other student reused key: %v", err)
	}
	different := input
	different.QuestionCount = 2
	if _, err = snapshotRepo.CreateSelfQuizSnapshot(ctx, "00000000-0000-0000-0000-000000000001", different, chosen); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("different request reused key: %v", err)
	}
	bad := input
	bad.StartKey = "invalid-version-key"
	invalid := append([]assessment.EligibleSelfQuizQuestion(nil), chosen...)
	invalid[0].Version = 2
	if _, err = snapshotRepo.CreateSelfQuizSnapshot(ctx, "00000000-0000-0000-0000-000000000001", bad, invalid); err == nil {
		t.Fatal("invalid question version accepted")
	}
	var leaked bool
	if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_attempts WHERE start_key='invalid-version-key')`).Scan(&leaked); err != nil || leaked {
		t.Fatalf("failed snapshot was partially persisted: %v", err)
	}
	_, err = db.Exec(ctx, `BEGIN;
INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES ('00000000-0000-0000-0000-000000000012','NOOPTION','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ('00000000-0000-0000-0000-000000000012',1,'mcq','missing answer option',0);
COMMIT;`)
	if err != nil {
		t.Fatal(err)
	}
	missingOption := input
	missingOption.StartKey = "missing-option-key"
	missingCandidate := append([]assessment.EligibleSelfQuizQuestion(nil), chosen...)
	missingCandidate[0].ID = "00000000-0000-0000-0000-000000000012"
	if _, err = snapshotRepo.CreateSelfQuizSnapshot(ctx, "00000000-0000-0000-0000-000000000001", missingOption, missingCandidate); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("question without correct option accepted: %v", err)
	}
	race := input
	race.StartKey = "self-race-key"
	type startResult struct {
		id  string
		err error
	}
	results := make(chan startResult, 2)
	for i := 0; i < 2; i++ {
		go func() {
			id, e := snapshotRepo.CreateSelfQuizSnapshot(ctx, "00000000-0000-0000-0000-000000000001", race, chosen)
			results <- startResult{id, e}
		}()
	}
	first, second := <-results, <-results
	if first.err != nil || second.err != nil || first.id == "" || first.id != second.id {
		t.Fatalf("concurrent retry diverged: %+v %+v", first, second)
	}
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", first.id, chosen[0].ID, assessment.AnswerWrite{MarkedForReview: true}); err != nil {
		t.Fatalf("mark unanswered for review: %v", err)
	}
	unmarked, err := snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", first.id, chosen[0].ID, assessment.AnswerWrite{})
	if err != nil || len(unmarked.Answers) != 1 || unmarked.Answers[0].MarkedForReview {
		t.Fatalf("unmark unanswered question: %+v %v", unmarked.Answers, err)
	}
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", first.id, chosen[0].ID, assessment.AnswerWrite{MarkedForReview: true}); err != nil {
		t.Fatalf("mark again: %v", err)
	}
	if _, err = db.Exec(ctx, `UPDATE assessment_attempts SET started_at=now()-interval '2 minutes',expires_at=now()-interval '1 minute' WHERE id=$1::uuid`, first.id); err != nil {
		t.Fatal(err)
	}
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", first.id, chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &answer}); !errors.Is(err, assessment.ErrAttemptExpired) {
		t.Fatalf("late answer was not rejected as expired: %v", err)
	}
	var expiredStatus string
	if err = db.QueryRow(ctx, `SELECT status FROM assessment_attempts WHERE id=$1::uuid`, first.id).Scan(&expiredStatus); err != nil || expiredStatus != "expired" {
		t.Fatalf("expiry was not persisted: %q %v", expiredStatus, err)
	}
	if _, err = snapshotRepo.SaveAnswer(ctx, "00000000-0000-0000-0000-000000000001", first.id, chosen[0].ID, assessment.AnswerWrite{SelectedOptionIndex: &answer}); !errors.Is(err, assessment.ErrAttemptExpired) {
		t.Fatalf("expired retry changed meaning: %v", err)
	}
	if _, err = snapshotRepo.RecordQuestionTime(ctx, "00000000-0000-0000-0000-000000000001", first.id, chosen[0].ID, 1); !errors.Is(err, assessment.ErrAttemptExpired) {
		t.Fatalf("expired time retry changed meaning: %v", err)
	}
	if _, err = New(db, nil).CreateSelfQuizSnapshot(ctx, "00000000-0000-0000-0000-000000000001", assessment.SelfQuizInput{PathID: input.PathID, SubjectID: input.SubjectID, QuestionCount: 1, TimeLimitMinutes: 5, StartKey: "missing-audit-key"}, chosen); err == nil {
		t.Fatal("snapshot accepted without audit")
	}
	if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_attempts WHERE start_key='missing-audit-key')`).Scan(&leaked); err != nil || leaked {
		t.Fatalf("audit failure left an attempt: %v", err)
	}
	_, err = db.Exec(ctx, `BEGIN;
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ('00000000-0000-0000-0000-000000000005',2,'mcq','new version',0);
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000005',2,0,'new answer');
UPDATE questions SET current_version=2 WHERE id='00000000-0000-0000-0000-000000000005';
COMMIT;`)
	if err != nil {
		t.Fatal(err)
	}
	var snapshotVersion int
	if err = db.QueryRow(ctx, `SELECT question_version FROM self_quiz_questions WHERE attempt_id=$1::uuid`, snapshotID).Scan(&snapshotVersion); err != nil || snapshotVersion != 1 {
		t.Fatalf("question snapshot changed after edit: version=%d err=%v", snapshotVersion, err)
	}
	if _, err = snapshotRepo.Submit(ctx, "00000000-0000-0000-0000-000000000002", snapshotID, "submit-key"); err == nil {
		t.Fatal("other student submitted the attempt")
	}
	selfResult, err := snapshotRepo.Submit(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, "submit-key")
	if err != nil || selfResult.Score != 100 || selfResult.TotalQuestions != 1 || selfResult.CorrectAnswers != 1 || !selfResult.Passed {
		t.Fatalf("self result: %+v %v", selfResult, err)
	}
	detail, err := snapshotRepo.GetResultDetail(ctx, "00000000-0000-0000-0000-000000000001", snapshotID)
	if err != nil || len(detail.Questions) != 1 || detail.Questions[0].QuestionVersion != 1 || !detail.Questions[0].Correct || detail.Questions[0].CorrectOptionIndex == nil || len(detail.Questions[0].Options) != 2 {
		t.Fatalf("self result review: %+v %v", detail, err)
	}
	if err = learningpg.New(db).SetSavedReview(ctx, "00000000-0000-0000-0000-000000000001", detail.Questions[0].QuestionID, true); err != nil {
		t.Fatal(err)
	}
	savedDetail, err := snapshotRepo.GetResultDetail(ctx, "00000000-0000-0000-0000-000000000001", snapshotID)
	if err != nil || len(savedDetail.Questions) != 1 || !savedDetail.Questions[0].CanSaveForReview || !savedDetail.Questions[0].SavedForReview || savedDetail.Questions[0].QuestionVersion != 1 || savedDetail.Result.Score != 100 {
		t.Fatalf("self review persisted state: %+v %v", savedDetail, err)
	}
	if err = learningpg.New(db).SetSavedReview(ctx, "00000000-0000-0000-0000-000000000001", detail.Questions[0].QuestionID, false); err != nil {
		t.Fatal(err)
	}
	if subjects := detail.SubjectResults; len(subjects) != 1 || subjects[0].Total != 1 || subjects[0].Correct != 1 || subjects[0].Score != 100 {
		t.Fatalf("self subject breakdown must count a multi-skill question once: %+v", subjects)
	}
	if _, err = snapshotRepo.GetResultDetail(ctx, "00000000-0000-0000-0000-000000000002", snapshotID); err == nil {
		t.Fatal("other student read self result")
	}
	page, err := snapshotRepo.ListResults(ctx, "00000000-0000-0000-0000-000000000001", 1, 20)
	if err != nil {
		t.Fatalf("self result list: %v", err)
	}
	foundSelf := false
	for _, item := range page.Items {
		if item.AttemptID == snapshotID {
			if !item.AllowQuestionReview {
				t.Fatal("self history hides review")
			}
			foundSelf = true
		}
	}
	if !foundSelf {
		t.Fatal("self attempt missing from result list")
	}
	reportScope := reporting.ResolvedScope{Kind: reporting.ScopeStudent, ActorUserID: "00000000-0000-0000-0000-000000000001", StudentIDs: []string{"00000000-0000-0000-0000-000000000001"}, StudentCount: 1}
	reportRepo := reportingpg.NewReportRepository(db)
	reportPage, err := reportRepo.Results(ctx, reportScope, reporting.Query{}, 1, 100)
	if err != nil {
		t.Fatalf("self result report: %v", err)
	}
	foundSelf = false
	for _, item := range reportPage.Items {
		if item.AttemptID == snapshotID {
			foundSelf = true
		}
	}
	if !foundSelf {
		t.Fatal("self attempt missing from student reports")
	}
	reportHandler := reportinghttp.New(reportingapp.NewService(reportRepo), selfQuizTestAuth{user: identity.User{ID: reportScope.ActorUserID, Roles: []identity.Role{identity.RoleStudent}}})
	reportResponse := httptest.NewRecorder()
	reportHandler.ServeHTTP(reportResponse, httptest.NewRequest(http.MethodGet, "/results?page=1&limit=100", nil))
	if reportResponse.Code != http.StatusOK {
		t.Fatalf("self result report HTTP status %d: %s", reportResponse.Code, reportResponse.Body.String())
	}
	var httpPage reporting.ResultPage
	if err = json.Unmarshal(reportResponse.Body.Bytes(), &httpPage); err != nil {
		t.Fatal(err)
	}
	foundSelf = false
	for _, item := range httpPage.Items {
		if item.AttemptID == snapshotID {
			foundSelf = true
		}
	}
	if !foundSelf {
		t.Fatal("self attempt missing from student report HTTP response")
	}
	filtered, err := reportRepo.Results(ctx, reportScope, reporting.Query{PathID: "00000000-0000-0000-0000-000000000003", SubjectID: "00000000-0000-0000-0000-000000000004"}, 1, 100)
	if err != nil {
		t.Fatalf("filtered self report: %v", err)
	}
	foundSelf = false
	for _, item := range filtered.Items {
		if item.AttemptID == snapshotID && item.Title == "اختبار ذاتي" {
			foundSelf = true
		}
	}
	if !foundSelf {
		t.Fatal("self attempt missing from filtered report")
	}
	otherScope := reporting.ResolvedScope{Kind: reporting.ScopeStudent, ActorUserID: "00000000-0000-0000-0000-000000000002"}
	otherPage, err := reportRepo.Results(ctx, otherScope, reporting.Query{}, 1, 100)
	if err != nil {
		t.Fatalf("other student report: %v", err)
	}
	for _, item := range otherPage.Items {
		if item.AttemptID == snapshotID {
			t.Fatal("other student can see self attempt")
		}
	}
	event, err := snapshotRepo.LearningSubmissionEvidence(ctx, "00000000-0000-0000-0000-000000000001", snapshotID)
	if err != nil || event.SourceKind != "self" || len(event.Questions) != 1 || !event.Questions[0].Answered || !event.Questions[0].Correct || len(event.Questions[0].SkillIDs) != 2 {
		t.Fatalf("self evidence did not use frozen skills: %+v %v", event, err)
	}
	if _, err = snapshotRepo.LearningSubmissionEvidence(ctx, "00000000-0000-0000-0000-000000000002", snapshotID); err == nil {
		t.Fatal("other student read evidence")
	}
	sink := learningapp.NewService(learningpg.New(db), nil)
	if err = sink.ApplyAssessmentSubmission(ctx, event); err != nil {
		t.Fatalf("apply self evidence: %v", err)
	}
	if err = sink.ApplyAssessmentSubmission(ctx, event); err != nil {
		t.Fatalf("repeat self evidence: %v", err)
	}
	overview, err := reportRepo.Overview(ctx, reportScope, reporting.Query{PathID: "00000000-0000-0000-0000-000000000003", SubjectID: "00000000-0000-0000-0000-000000000004", ResultLimit: 100, AttemptLimit: 100})
	if err != nil || overview.Assessment.ResultCount < 1 || overview.Assessment.AttemptCount < 1 {
		t.Fatalf("self result must contribute to student report totals: %+v %v", overview.Assessment, err)
	}
	var evidenceCount int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM mastery_evidence WHERE self_attempt_id=$1::uuid`, snapshotID).Scan(&evidenceCount); err != nil || evidenceCount != 1 {
		t.Fatalf("duplicate evidence: %d %v", evidenceCount, err)
	}
	detail, err = snapshotRepo.GetResultDetail(ctx, "00000000-0000-0000-0000-000000000001", snapshotID)
	if err != nil || detail.SkillAnalysis == nil || !detail.SkillAnalysis.Complete || len(detail.SkillAnalysis.Items) != 2 {
		t.Fatalf("self skill analysis: %+v %v", detail.SkillAnalysis, err)
	}
	if _, err = db.Exec(ctx, `UPDATE skills SET kind='sub',parent_skill_id='00000000-0000-0000-0000-000000000010' WHERE id='00000000-0000-0000-0000-000000000011'`); err != nil {
		t.Fatal(err)
	}
	detail, err = snapshotRepo.GetResultDetail(ctx, "00000000-0000-0000-0000-000000000001", snapshotID)
	if err != nil || detail.SkillAnalysis == nil || len(detail.SkillAnalysis.Items) != 2 {
		t.Fatalf("expected two self skill rows: %+v %v", detail.SkillAnalysis, err)
	}
	mainSkill, subSkill := detail.SkillAnalysis.Items[0], detail.SkillAnalysis.Items[1]
	if mainSkill.Level != "main" || subSkill.Level != "sub" || subSkill.ParentSkillID != mainSkill.SkillID || subSkill.Mastery != 100 || subSkill.QuestionCount != 1 {
		t.Fatalf("self subskill relation should preserve submitted evidence: %+v %+v", mainSkill, subSkill)
	}
	if _, err = db.Exec(ctx, `DELETE FROM mastery_evidence_skills WHERE evidence_id IN (SELECT id FROM mastery_evidence WHERE self_attempt_id=$1::uuid) AND skill_id='00000000-0000-0000-0000-000000000010'`, snapshotID); err != nil {
		t.Fatal(err)
	}
	detail, err = snapshotRepo.GetResultDetail(ctx, "00000000-0000-0000-0000-000000000001", snapshotID)
	if err != nil || detail.SkillAnalysis == nil || detail.SkillAnalysis.Complete || len(detail.SkillAnalysis.Items) != 0 {
		t.Fatalf("incomplete skill snapshot should not be reported: %+v %v", detail.SkillAnalysis, err)
	}
	retried, err := snapshotRepo.Submit(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, "submit-key")
	if err != nil || retried.Score != selfResult.Score {
		t.Fatalf("submit retry: %+v %v", retried, err)
	}
	if _, err = snapshotRepo.Submit(ctx, "00000000-0000-0000-0000-000000000001", snapshotID, "different-key"); !errors.Is(err, assessment.ErrAttemptSubmitted) {
		t.Fatalf("different submit key accepted: %v", err)
	}
	if _, err = New(db, nil).Submit(ctx, "00000000-0000-0000-0000-000000000001", first.id, "failed-audit"); err == nil {
		t.Fatal("submission without audit succeeded")
	}
	var leakedResult bool
	if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_results WHERE attempt_id=$1::uuid)`, first.id).Scan(&leakedResult); err != nil || leakedResult {
		t.Fatalf("failed audit left result: %v %v", leakedResult, err)
	}
	type submitResult struct {
		result assessment.Result
		err    error
	}
	concurrentSubmits := make(chan submitResult, 2)
	for i := 0; i < 2; i++ {
		go func() {
			result, e := snapshotRepo.Submit(ctx, "00000000-0000-0000-0000-000000000001", first.id, "expired-submit")
			concurrentSubmits <- submitResult{result, e}
		}()
	}
	for i := 0; i < 2; i++ {
		timed := <-concurrentSubmits
		if timed.err != nil || timed.result.TotalQuestions != 1 || timed.result.Unanswered != 1 || timed.result.Score != 0 || timed.result.Passed {
			t.Fatalf("expired concurrent submit: %+v %v", timed.result, timed.err)
		}
	}
	timedEvidence, err := snapshotRepo.LearningSubmissionEvidence(ctx, "00000000-0000-0000-0000-000000000001", first.id)
	if err != nil || len(timedEvidence.Questions) != 1 || timedEvidence.Questions[0].Answered {
		t.Fatalf("review flag counted as answer: %+v %v", timedEvidence, err)
	}
	for _, sql := range []string{
		`DELETE FROM review_card_skills WHERE review_card_id IN (SELECT id FROM review_cards WHERE student_id='00000000-0000-0000-0000-000000000001')`,
		`DELETE FROM review_cards WHERE student_id='00000000-0000-0000-0000-000000000001'`,
		`DELETE FROM skill_progress WHERE student_id='00000000-0000-0000-0000-000000000001'`,
		`DELETE FROM mastery_evidence_skills WHERE evidence_id IN (SELECT id FROM mastery_evidence WHERE self_attempt_id IN ($1::uuid,$2::uuid,$3::uuid))`,
		`DELETE FROM mastery_evidence WHERE self_attempt_id IN ($1::uuid,$2::uuid,$3::uuid)`,
	} {
		if strings.Contains(sql, "$1") {
			_, err = db.Exec(ctx, sql, snapshotID, liveAttempt.ID, wrongID)
		} else {
			_, err = db.Exec(ctx, sql)
		}
		if err != nil {
			t.Fatalf("cleanup learning evidence: %v", err)
		}
	}
	for _, id := range []string{snapshotID, first.id, liveAttempt.ID, wrongID} {
		for _, sql := range []string{`DELETE FROM assessment_results WHERE self_attempt_id=$1::uuid`, `DELETE FROM assessment_answers WHERE self_attempt_id=$1::uuid`, `DELETE FROM self_quiz_question_skills WHERE attempt_id=$1::uuid`, `DELETE FROM self_quiz_questions WHERE attempt_id=$1::uuid`, `DELETE FROM self_quiz_target_skills WHERE attempt_id=$1::uuid`, `DELETE FROM self_quiz_settings WHERE attempt_id=$1::uuid`, `DELETE FROM assessment_attempts WHERE id=$1::uuid`} {
			if _, err = db.Exec(ctx, sql, id); err != nil {
				t.Fatal(err)
			}
		}
	}
	badAnswers := []string{
		`INSERT INTO assessment_answers(attempt_id,question_id,question_version,selected_option_index) VALUES ('00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000005',1,0)`,
		`INSERT INTO assessment_answers(attempt_id,self_attempt_id,question_id,question_version,selected_option_index) VALUES ('00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000006',1,0)`,
	}
	for _, sql := range badAnswers {
		if _, err = db.Exec(ctx, sql); err == nil {
			t.Fatalf("invalid answer accepted: %s", sql)
		}
	}
	if _, err = db.Exec(ctx, `INSERT INTO assessment_answers(attempt_id,self_attempt_id,question_id,question_version,selected_option_index) VALUES ('00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000005',1,0)`); err != nil {
		t.Fatalf("valid answer: %v", err)
	}
	result := `INSERT INTO assessment_results(attempt_id,self_attempt_id,self_attempt_kind,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed) VALUES ('00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','self',$1::uuid,100,1,1,0,0,true)`
	if _, err = db.Exec(ctx, result, "00000000-0000-0000-0000-000000000002"); err == nil {
		t.Fatal("another student owned the result")
	}
	if _, err = db.Exec(ctx, result, "00000000-0000-0000-0000-000000000001"); err != nil {
		t.Fatalf("valid result: %v", err)
	}
	evidence := `INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,self_attempt_id,self_attempt_kind,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at) VALUES ($1::uuid,$2,$3::uuid,'00000000-0000-0000-0000-000000000007','self',$4::uuid,1,'00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004',true,true,now())`
	owner, other := "00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"
	attempt, firstQuestion, otherQuestion := "00000000-0000-0000-0000-000000000007", "00000000-0000-0000-0000-000000000005", "00000000-0000-0000-0000-000000000006"
	for _, tc := range []struct {
		student, kind string
		source        any
		question      string
	}{
		{owner, "recheck", nil, firstQuestion},
		{other, "recheck", attempt, firstQuestion},
		{owner, "remediation", attempt, firstQuestion},
		{owner, "recheck", attempt, otherQuestion},
	} {
		if _, err = db.Exec(ctx, evidence, tc.student, tc.kind, tc.source, tc.question); err == nil {
			t.Fatalf("invalid evidence accepted: %+v", tc)
		}
	}
	if _, err = db.Exec(ctx, evidence, owner, "recheck", attempt, firstQuestion); err != nil {
		t.Fatalf("valid self evidence: %v", err)
	}
	_, err = db.Exec(ctx, `
BEGIN;
INSERT INTO assessments(id,assessment_code) VALUES ('00000000-0000-0000-0000-000000000008','PREPARED');
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode) VALUES ('00000000-0000-0000-0000-000000000008',1,'prepared','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','normal','exam');
INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES ('00000000-0000-0000-0000-000000000008',1,'00000000-0000-0000-0000-000000000006',1);
COMMIT;
INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,attempt_number) VALUES ('00000000-0000-0000-0000-000000000009','00000000-0000-0000-0000-000000000008',1,'00000000-0000-0000-0000-000000000001',1);
INSERT INTO assessment_answers(attempt_id,assessment_id,assessment_version,question_id,question_version,selected_option_index) VALUES ('00000000-0000-0000-0000-000000000009','00000000-0000-0000-0000-000000000008',1,'00000000-0000-0000-0000-000000000006',1,0);`)
	if err != nil {
		t.Fatalf("prepared assessment regressed: %v", err)
	}
	if _, err = db.Exec(ctx, string(timingDown)); err != nil {
		t.Fatalf("timing downgrade after restore: %v", err)
	}
	for _, file := range []string{
		"000094_question_publication_continuity", "000092_question_collection_lifecycle",
		"000078_smart_question_collections", "000077_attempt_question_banks", "000075_question_collections",
	} {
		sql, e := os.ReadFile("../../../../migrations/" + file + ".down.sql")
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(sql)); e != nil {
			t.Fatalf("rollback %s: %v", file, e)
		}
	}
	down, err := os.ReadFile("../../../../migrations/000055_self_quiz_attempts.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	// A rollback must never discard a user's self attempt. Execute its body in
	// a transaction so the expected exception cannot poison the pool.
	downBody := strings.TrimSpace(string(down))
	downBody = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(strings.TrimPrefix(downBody, "BEGIN;")), "COMMIT;"))
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, downBody); err == nil {
		_ = tx.Rollback(ctx)
		t.Fatal("down migration accepted existing self attempts")
	}
	if err = tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	var exists bool
	if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_attempts WHERE id='00000000-0000-0000-0000-000000000007')`).Scan(&exists); err != nil || !exists {
		t.Fatalf("self attempt lost after refused rollback: %v", err)
	}
	_, err = db.Exec(ctx, `
DELETE FROM mastery_evidence WHERE self_attempt_id='00000000-0000-0000-0000-000000000007';
DELETE FROM assessment_results WHERE self_attempt_id='00000000-0000-0000-0000-000000000007';
DELETE FROM assessment_answers WHERE self_attempt_id='00000000-0000-0000-0000-000000000007';
DELETE FROM self_quiz_questions WHERE attempt_id='00000000-0000-0000-0000-000000000007';
DELETE FROM self_quiz_settings WHERE attempt_id='00000000-0000-0000-0000-000000000007';
DELETE FROM assessment_attempts WHERE id='00000000-0000-0000-0000-000000000007';`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(down)); err != nil {
		t.Fatalf("down migration without self attempts: %v", err)
	}
	if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_answers WHERE attempt_id='00000000-0000-0000-0000-000000000009')`).Scan(&exists); err != nil || !exists {
		t.Fatalf("prepared answer lost on rollback: %v", err)
	}
	if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_answers WHERE attempt_id='00000000-0000-0000-0000-000000000106')`).Scan(&oldAnswer); err != nil || !oldAnswer {
		t.Fatalf("preexisting answer lost on rollback: %v", err)
	}
}
