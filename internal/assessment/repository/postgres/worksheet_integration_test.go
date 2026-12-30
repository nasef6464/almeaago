package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestTeacherWorksheetScopeAndPinnedContentPostgres(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	const (
		teacher = "00000000-0000-4000-8000-000000000401"
		schoolA = "00000000-0000-4000-8000-000000000402"
		schoolB = "00000000-0000-4000-8000-000000000403"
		classA  = "00000000-0000-4000-8000-000000000404"
		classB  = "00000000-0000-4000-8000-000000000405"
		path    = "00000000-0000-4000-8000-000000000406"
		subject = "00000000-0000-4000-8000-000000000407"
		qa      = "00000000-0000-4000-8000-000000000408"
		qb      = "00000000-0000-4000-8000-000000000409"
	)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1,'draft-edit@example.invalid','Teacher','test')`, teacher)
	exec(`INSERT INTO user_roles(user_id,role) VALUES($1,'teacher')`, teacher)
	exec(`INSERT INTO schools(id,code,name) VALUES($1,'DRAFT-A','School A'),($2,'DRAFT-B','School B')`, schoolA, schoolB)
	exec(`INSERT INTO school_contracts(school_id,status) VALUES($1,'active'),($2,'active')`, schoolA, schoolB)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) SELECT id,'SCHOOL_ASSESSMENTS',true FROM school_contracts WHERE school_id IN($1,$2)`, schoolA, schoolB)
	exec(`INSERT INTO classes(id,school_id,code,name) VALUES($1,$2,'DRAFT-A','A'),($3,$4,'DRAFT-B','B')`, classA, schoolA, classB, schoolB)
	exec(`INSERT INTO paths(id,code,name) VALUES($1,'DRAFT-P','Path')`, path)
	exec(`INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'DRAFT-S','Subject')`, subject, path)
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$3,'teacher','active'),($2,$3,'teacher','active')`, schoolA, schoolB, teacher)
	exec(`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id) VALUES($1,$5,$2,$6),($3,$5,$4,$6)`, schoolA, classA, schoolB, classB, teacher, subject)
	// The question-to-current-version FK is deferred within the transaction.
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO questions(id,question_code,owner_type,owner_id,path_id,subject_id,workflow_status) VALUES($1,'DRAFT-Q-A','school',$2,$5,$6,'approved'),($3,'DRAFT-Q-B','school',$4,$5,$6,'approved')`, []any{qa, schoolA, qb, schoolB, path, subject}},
		{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1,1,'mcq','A',0),($2,1,'mcq','B',0)`, []any{qa, qb}},
		{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'a'),($1,1,1,'wrong'),($2,1,0,'b'),($2,1,1,'wrong')`, []any{qa, qb}},
	} {
		if _, err = tx.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	repo := New(db, operationspg.NewAuditWriter())
	// This bank version remains the published one while an editorial update is pending.
	exec(`UPDATE questions SET published_version=1 WHERE id IN($1,$2)`, qa, qb)
	write := assessment.Write{SchoolDraftSchoolID: schoolA, Code: "EDIT-BOUND", OwnerType: assessment.OwnerTeacher, OwnerUserID: teacher, AssignedTeacherID: teacher, Version: assessment.Version{
		Title: "Original", Description: "هدف الورقة: الكسور\nاكتب خطوات الحل.", PathID: path, SubjectID: subject, Kind: assessment.KindNormal, NormalMode: assessment.ModePractice, AccessType: assessment.AccessPrivate, PracticeFeedbackMode: assessment.PracticeFeedbackAfterAnswer, MaxAttempts: 2, PassingScore: 60, OptionLayout: "auto", Presentation: []byte(`{}`),
	}, Questions: []assessment.QuestionPlacement{{QuestionID: qa, QuestionVersion: 1, Points: 1}}}
	draft, err := repo.Create(ctx, teacher, write)
	if err != nil {
		t.Fatal(err)
	}
	if draft.SchoolDraftSchoolID != schoolA {
		t.Fatalf("missing bound scope: %+v", draft)
	}

	worksheet, err := repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, false)
	if err != nil || len(worksheet.Questions) != 1 || worksheet.Questions[0].Text != "A" || len(worksheet.Questions[0].Options) != 2 || worksheet.AnswerKey != nil || worksheet.Description != write.Version.Description {
		t.Fatalf("worksheet: %+v %v", worksheet, err)
	}
	raw, _ := json.Marshal(worksheet)
	if strings.Contains(string(raw), "answerKey") || strings.Contains(string(raw), "correctOptionIndex") {
		t.Fatal("question-only worksheet serialized an answer key")
	}
	keyed, err := repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true)
	if err != nil || len(keyed.AnswerKey) != 1 || keyed.AnswerKey[0].QuestionVersion != 1 || keyed.AnswerKey[0].CorrectOptionIndex != 0 || keyed.Description != "" {
		t.Fatalf("pinned key: %+v %v", keyed, err)
	}
	// Legacy/corrupt descriptions are bounded before returning print payloads.
	exec(`UPDATE assessment_versions SET description=$2 WHERE assessment_id=$1 AND version=1`, draft.ID, strings.Repeat("س", 4001))
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, false); !errors.Is(err, assessment.ErrWorksheetTooLarge) {
		t.Fatalf("description byte limit: %v", err)
	}
	exec(`UPDATE assessment_versions SET description=$2 WHERE assessment_id=$1 AND version=1`, draft.ID, write.Version.Description)
	// The added instructions count against the aggregate printable text budget.
	exec(`UPDATE question_versions SET text_content=$2 WHERE question_id=$1 AND version=1`, qa, strings.Repeat("a", worksheetMaxBytes-len(write.Version.Description)+1))
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, false); !errors.Is(err, assessment.ErrWorksheetTooLarge) {
		t.Fatalf("combined worksheet byte limit: %v", err)
	}
	exec(`UPDATE question_versions SET text_content='A' WHERE question_id=$1 AND version=1`, qa)

	if _, err = repo.ReadTeacherWorksheet(ctx, schoolA, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("non-owner: %v", err)
	}
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision+1, true); !errors.Is(err, assessment.ErrVersionConflict) {
		t.Fatalf("stale revision: %v", err)
	}
	exec(`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1,2,'mcq','new draft',1)`, qa)
	exec(`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,2,0,'new wrong'),($1,2,1,'new correct')`, qa)
	exec(`INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES($1,1,$2,$3)`, qa, path, subject)
	exec(`UPDATE questions SET current_version=2,workflow_status='pending_review' WHERE id=$1`, qa)
	pinned, err := repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true)
	if err != nil || pinned.Questions[0].Text != "A" || pinned.AnswerKey[0].CorrectOptionIndex != 0 {
		t.Fatalf("editorial version must not replace pin: %+v %v", pinned, err)
	}
	exec(`UPDATE questions SET workflow_status='approved',published_version=2 WHERE id=$1`, qa)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("no longer published pin must not silently switch: %v", err)
	}
	exec(`UPDATE questions SET current_version=1,published_version=1,workflow_status='approved' WHERE id=$1`, qa)

	// Reject unmanaged embedded media even if the HTML uses an unquoted source.
	exec(`UPDATE question_versions SET text_content='<img src=https://example.invalid/untracked.png>' WHERE question_id=$1 AND version=1`, qa)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrWorksheetUnsupported) {
		t.Fatalf("raw media must not be printable: %v", err)
	}
	exec(`UPDATE question_versions SET text_content='A' WHERE question_id=$1 AND version=1`, qa)
	const asset = "00000000-0000-4000-8000-000000000499"
	exec(`INSERT INTO assets(id,object_key,public_url,mime_type,size_bytes,status) VALUES($1,'question-figures/test.webp','https://example.invalid/test.webp','image/webp',100,'active')`, asset)
	exec(`UPDATE question_versions SET image_asset_id=$2 WHERE question_id=$1 AND version=1`, qa, asset)
	withFigure, err := repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, false)
	if err != nil || withFigure.Questions[0].ImageURL != "https://example.invalid/test.webp" {
		t.Fatalf("approved public figure missing: %+v %v", withFigure, err)
	}
	exec(`UPDATE assets SET size_bytes=30000000 WHERE id=$1`, asset)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrWorksheetTooLarge) {
		t.Fatalf("asset byte cap: %v", err)
	}
	exec(`UPDATE assets SET size_bytes=100,public_url=NULL WHERE id=$1`, asset)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrWorksheetUnsupported) {
		t.Fatalf("private asset must not be exported: %v", err)
	}
	exec(`UPDATE question_versions SET image_asset_id=NULL WHERE question_id=$1 AND version=1`, qa)
	exec(`UPDATE teaching_assignments SET status='revoked' WHERE school_id=$1`, schoolA)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("revoked assignment despite school B membership: %v", err)
	}
	exec(`UPDATE teaching_assignments SET status='active' WHERE school_id=$1`, schoolA)
	exec(`UPDATE school_contracts SET status='inactive' WHERE school_id=$1`, schoolA)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("inactive contract: %v", err)
	}
	exec(`UPDATE school_contracts SET status='active' WHERE school_id=$1`, schoolA)
	exec(`UPDATE school_contracts SET metadata='{"allowedPaths":["unlicensed"]}' WHERE school_id=$1`, schoolA)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("revoked path license: %v", err)
	}
	exec(`UPDATE school_contracts SET metadata='{}' WHERE school_id=$1`, schoolA)
	exec(`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2`, schoolA, teacher)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("revoked school membership: %v", err)
	}
	exec(`UPDATE school_memberships SET status='active' WHERE school_id=$1 AND user_id=$2`, schoolA, teacher)
	exec(`DELETE FROM user_roles WHERE user_id=$1 AND role='teacher'`, teacher)
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("revoked teacher role: %v", err)
	}
	exec(`INSERT INTO user_roles(user_id,role) VALUES($1,'teacher')`, teacher)
	got, err := repo.Get(ctx, draft.ID)
	if err != nil || got.Revision != draft.Revision || got.CurrentVersion != draft.CurrentVersion || got.IsPublished {
		t.Fatalf("read changed draft: %+v %v", got, err)
	}
	if err = repo.PublishSchoolDraft(ctx, teacher, draft.ID, draft.Revision, assessment.OwnerTeacher, []string{classA}); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.ReadTeacherWorksheet(ctx, teacher, draft.ID, draft.Revision, true); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("published assessment no longer eligible: %v", err)
	}
}
