package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// A new material mock can pin only its own exact current or archived taxonomy.
func TestSubjectSpecializedMockPinnedScopePostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("migrated disposable local PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if config.ConnConfig.Host != "127.0.0.1" && config.ConnConfig.Host != "localhost" && config.ConnConfig.Host != "::1" {
		t.Fatal("loopback database required")
	}
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	var path, a, b string
	if err = tx.QueryRow(ctx, `INSERT INTO paths(code,name) VALUES('NAFES-SUBJECT-MOCK-TEST','Synthetic path') RETURNING id::text`).Scan(&path); err != nil {
		t.Fatal(err)
	}
	if err = tx.QueryRow(ctx, `INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'MOCK-A','A') RETURNING id::text`, path).Scan(&a); err != nil {
		t.Fatal(err)
	}
	if err = tx.QueryRow(ctx, `INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'MOCK-B','B') RETURNING id::text`, path).Scan(&b); err != nil {
		t.Fatal(err)
	}
	makePin := func(code, p, s string, current int) string {
		t.Helper()
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO questions(question_code,path_id,subject_id,workflow_status,current_version) VALUES($1,NULLIF($2,'')::uuid,NULLIF($3,'')::uuid,'approved',$4) RETURNING id::text`, code, p, s, current).Scan(&id); err != nil {
			t.Fatal(err)
		}
		for version := 1; version <= current; version++ {
			if _, err := tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1::uuid,$2,'mcq','synthetic pin',0)`, id, version); err != nil {
				t.Fatal(err)
			}
		}
		return id
	}
	same := makePin("MOCK-A-PIN", path, a, 1)
	sibling := makePin("MOCK-B-PIN", path, b, 1)
	global := makePin("MOCK-GLOBAL-PIN", "", "", 1)
	moved := makePin("MOCK-MOVED-PIN", path, b, 2)
	unsnap := makePin("MOCK-UNSNAP-PIN", path, a, 2)
	if _, err = tx.Exec(ctx, `INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES($1::uuid,1,$2::uuid,$3::uuid)`, moved, path, a); err != nil {
		t.Fatal(err)
	}
	repo := New(db, nil)
	for _, tc := range []struct {
		name, id string
		version  int
		allowed  bool
	}{
		{"same subject current", same, 1, true}, {"sibling grade/material", sibling, 1, false}, {"legacy global", global, 1, false},
		{"archived exact before move", moved, 1, true}, {"current other material", moved, 2, false}, {"missing old taxonomy snapshot", unsnap, 1, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := assessment.Write{OwnerType: assessment.OwnerPlatform, Version: assessment.Version{Kind: assessment.KindMock, MockCategory: "specialized", PathID: path, SubjectID: a}, Questions: []assessment.QuestionPlacement{{QuestionID: tc.id, QuestionVersion: tc.version}}}
			err := repo.validateRefs(ctx, tx, w)
			if tc.allowed && err != nil {
				t.Fatalf("expected allowed exact pin, got %v", err)
			}
			if !tc.allowed && !errors.Is(err, assessment.ErrConflict) {
				t.Fatalf("expected scope conflict, got %v", err)
			}
		})
	}
	t.Log("ACTUAL_SUBJECT_MOCK_PINNED_SCOPE_POSTGRES")
}

// Exercise real migrated constraints plus repository create, publish, scoped
// placement, kind-filtered pagination and the pinned attempt lifecycle.
func TestSubjectMockPlacementLifecyclePostgres(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("requires isolated migrated PostgreSQL")
	}
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "localhost" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback database required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	suffix := fmt.Sprint(time.Now().UnixNano())
	insert := func(sql string, args ...any) string {
		t.Helper()
		var id string
		if e := db.QueryRow(ctx, sql, args...).Scan(&id); e != nil {
			t.Fatal(e)
		}
		return id
	}
	actor := insert(`INSERT INTO users(email,name,password_hash) VALUES($1,'synthetic subject mock QA','synthetic-only') RETURNING id::text`, "subject-mock-"+suffix+"@example.invalid")
	path := insert(`INSERT INTO paths(code,name) VALUES($1,'synthetic subject mock path') RETURNING id::text`, "subject-mock-"+suffix)
	a := insert(`INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'A','QA A') RETURNING id::text`, path)
	b := insert(`INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'B','QA B') RETURNING id::text`, path)
	pin := func(subject, code string) string {
		tx, e := db.Begin(ctx)
		if e != nil {
			t.Fatal(e)
		}
		defer tx.Rollback(ctx)
		var id string
		if e = tx.QueryRow(ctx, `INSERT INTO questions(question_code,path_id,subject_id,workflow_status,current_version) VALUES($1,$2::uuid,$3::uuid,'approved',1) RETURNING id::text`, code+suffix, path, subject).Scan(&id); e != nil {
			t.Fatal(e)
		}
		if _, e = tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1::uuid,1,'mcq','synthetic question',0)`, id); e != nil {
			t.Fatal(e)
		}
		if _, e = tx.Exec(ctx, `INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'correct'),($1::uuid,1,1,'other')`, id); e != nil {
			t.Fatal(e)
		}
		if e = tx.Commit(ctx); e != nil {
			t.Fatal(e)
		}

		return id
	}
	qa, qb := pin(a, "a"), pin(b, "b")
	repo := New(db, operationspg.NewAuditWriter())
	var first assessment.Placement
	var materialMocks []assessment.Placement
	create := func(subject, qid, code string, kind assessment.Kind) assessment.Placement {
		t.Helper()
		v := assessment.Version{Title: "Synthetic " + code, PathID: path, SubjectID: subject, Kind: kind, AccessType: assessment.AccessFree, MaxAttempts: 2, PassingScore: 60, OptionLayout: "auto", Presentation: json.RawMessage("{}"), PracticeFeedbackMode: "after_submission"}
		if kind == assessment.KindMock {
			target := float64(60)
			strict := false
			v.MockCategory = "specialized"
			v.MockTargetScore = &target
			v.MockStrictSectionLock = &strict
			v.MockPresentationMode = "flexible"
		} else {
			v.NormalMode = assessment.ModeExam
		}
		def, e := repo.Create(ctx, actor, assessment.Write{Code: code + suffix, OwnerType: assessment.OwnerPlatform, IsVisible: true, Version: v, Questions: []assessment.QuestionPlacement{{QuestionID: qid, QuestionVersion: 1, Points: 1}}})
		if e != nil {
			t.Fatal(e)
		}
		def, e = repo.SetWorkflow(ctx, actor, def.ID, def.Revision, assessment.WorkflowApproved, "")
		if e != nil {
			t.Fatal(e)
		}
		def, e = repo.SetPublication(ctx, actor, def.ID, def.Revision, true)
		if e != nil {
			t.Fatal(e)
		}
		w := assessment.PlacementWrite{Slot: assessment.PlacementTests, PathID: path, SubjectID: subject, AccessType: assessment.PlacementAccessFree, IsVisible: true}
		out, e := repo.CreatePlacement(ctx, actor, def.ID, w)
		if e != nil {
			t.Fatal(e)
		}
		if kind == assessment.KindMock {
			w.SubjectID = b
			if subject == a {
				if _, e = repo.CreatePlacement(ctx, actor, def.ID, w); e == nil {
					t.Fatal("foreign subject placement accepted")
				}
			}
			w.SubjectID = subject
			w.Slot = assessment.PlacementTraining
			if _, e = repo.CreatePlacement(ctx, actor, def.ID, w); e == nil {
				t.Fatal("mock training placement accepted")
			}
		}
		return out
	}
	for i := 0; i < 3; i++ {
		m := create(a, qa, fmt.Sprintf("mock-%d-", i), assessment.KindMock)
		materialMocks = append(materialMocks, m)
		if i == 0 {
			first = m
		}
		create(a, qa, fmt.Sprintf("normal-%d-", i), assessment.KindNormal)
	}
	create(b, qb, "other-", assessment.KindMock)
	for _, kind := range []assessment.Kind{assessment.KindMock, assessment.KindNormal} {
		query := assessment.LearnerPlacementQuery{PathID: path, SubjectID: a, Slot: assessment.PlacementTests, AssessmentKind: kind, Page: 1, Limit: 2}
		firstPage, e := repo.ListLearnerPlacements(ctx, actor, query)
		if e != nil || len(firstPage.Items) != 2 || !firstPage.HasMore {
			t.Fatalf("filtered page 1: %+v %v", firstPage, e)
		}
		query.Page = 2
		secondPage, e := repo.ListLearnerPlacements(ctx, actor, query)
		if e != nil || len(secondPage.Items) != 1 || secondPage.HasMore {
			t.Fatalf("filtered page 2: %+v %v", secondPage, e)
		}
		for _, row := range append(firstPage.Items, secondPage.Items...) {
			if row.SubjectID != a || row.AssessmentKind != kind {
				t.Fatalf("cross scope/kind: %+v", row)
			}
		}
	}
	if _, e := repo.Start(ctx, actor, first.AssessmentID, "mock-direct-"+suffix); e == nil {
		t.Fatal("direct start bypassed subject placement attempt budget")
	}
	if _, e := repo.SingleShotSubmit(ctx, actor, first.AssessmentID, assessment.SingleShotSubmissionRequest{SubmissionKey: "mock-single-shot-" + suffix, Answers: map[string]int{qa: 0}, TimeSpentSeconds: 1, Source: "test"}); e == nil {
		t.Fatal("direct single-shot bypassed subject placement attempt budget")
	}
	var directCount int
	if e := db.QueryRow(ctx, `SELECT count(*) FROM assessment_attempts WHERE assessment_id=$1::uuid AND student_id=$2::uuid`, first.AssessmentID, actor).Scan(&directCount); e != nil || directCount != 0 {
		t.Fatalf("unexpected direct attempt count %d %v", directCount, e)
	}
	attempt, e := repo.StartPlacement(ctx, actor, first.ID, "mock-start-"+suffix)
	if e != nil {
		t.Fatal(e)
	}
	answer := 0
	if _, e = repo.SaveAnswer(ctx, actor, attempt.ID, qa, assessment.AnswerWrite{SelectedOptionIndex: &answer}); e != nil {
		t.Fatal(e)
	}
	result, e := repo.Submit(ctx, actor, attempt.ID, "mock-submit-"+suffix)
	if e != nil || result.Score != 100 {
		t.Fatalf("mock result: %+v %v", result, e)
	}
	school := insert(`INSERT INTO schools(code,name) VALUES($1,'synthetic school') RETURNING id::text`, "subject-mock-"+suffix)
	for i, update := range []string{
		`UPDATE assessments SET owner_type='school',owner_school_id=$2::uuid WHERE id=$1::uuid`,
		`UPDATE assessments SET school_draft_school_id=$2::uuid WHERE id=$1::uuid`,
	} {
		m := materialMocks[i+1]
		// Simulate a historical/free placement with an ineligible definition.
		if _, e = db.Exec(ctx, update, m.AssessmentID, school); e != nil {
			t.Fatal(e)
		}
		w := assessment.PlacementWrite{Slot: assessment.PlacementTests, PathID: path, SubjectID: a, AccessType: assessment.PlacementAccessFree, IsVisible: true}
		if _, e = repo.CreatePlacement(ctx, actor, m.AssessmentID, w); e == nil {
			t.Fatal("ineligible school mock placement accepted")
		}
		if _, e = repo.GetPlacementAccessContext(ctx, m.ID); e == nil {
			t.Fatal("ineligible school mock access accepted")
		}
		if _, e = repo.StartPlacement(ctx, actor, m.ID, fmt.Sprintf("school-mock-%d-%s", i, suffix)); e == nil {
			t.Fatal("ineligible school mock start accepted")
		}
	}
	query := assessment.LearnerPlacementQuery{PathID: path, SubjectID: a, Slot: assessment.PlacementTests, AssessmentKind: assessment.KindMock, Page: 1, Limit: 10}
	listed, e := repo.ListLearnerPlacements(ctx, actor, query)
	if e != nil || len(listed.Items) != 1 || listed.Items[0].PlacementID != first.ID {
		t.Fatalf("school scope leaked into list: %+v %v", listed, e)
	}
	progress, e := repo.CountLearnerPlacementProgress(ctx, actor, query)
	if e != nil || progress.Total != 1 || progress.Completed != 1 {
		t.Fatalf("school scope leaked into progress: %+v %v", progress, e)
	}
	t.Log("ACTUAL_SUBJECT_MOCK_PLACEMENT_LIFECYCLE_POSTGRES")
}
