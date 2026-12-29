package postgres

import (
	"context"
	"errors"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestSchoolBoundDraftEditScopePostgres(t *testing.T) {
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
		{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'a'),($2,1,0,'b')`, []any{qa, qb}},
	} {
		if _, err = tx.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	repo := New(db, operationspg.NewAuditWriter())
	write := assessment.Write{SchoolDraftSchoolID: schoolA, Code: "EDIT-BOUND", OwnerType: assessment.OwnerTeacher, OwnerUserID: teacher, AssignedTeacherID: teacher, Version: assessment.Version{
		Title: "Original", PathID: path, SubjectID: subject, Kind: assessment.KindNormal, NormalMode: assessment.ModePractice, AccessType: assessment.AccessPrivate, PracticeFeedbackMode: assessment.PracticeFeedbackAfterAnswer, MaxAttempts: 2, PassingScore: 60, OptionLayout: "auto", Presentation: []byte(`{}`),
	}, Questions: []assessment.QuestionPlacement{{QuestionID: qa, QuestionVersion: 1, Points: 1}}}
	draft, err := repo.Create(ctx, teacher, write)
	if err != nil {
		t.Fatal(err)
	}
	if draft.SchoolDraftSchoolID != schoolA {
		t.Fatalf("missing bound scope: %+v", draft)
	}
	write.SchoolDraftSchoolID = ""
	fail := func(name string, w assessment.Write, rev int) {
		t.Helper()
		if _, err := repo.Update(ctx, teacher, draft.ID, rev, w); !errors.Is(err, assessment.ErrConflict) && !errors.Is(err, assessment.ErrVersionConflict) {
			t.Fatalf("%s: expected conflict, got %v", name, err)
		}
		got, err := repo.Get(ctx, draft.ID)
		if err != nil || got.Revision != draft.Revision || got.CurrentVersion != draft.CurrentVersion || len(got.Questions) != 1 || got.Questions[0].QuestionID != qa || got.SchoolDraftSchoolID != schoolA || got.IsVisible || got.IsPublished {
			t.Fatalf("%s changed draft: %+v %v", name, got, err)
		}
	}
	foreign := write
	foreign.Questions = []assessment.QuestionPlacement{{QuestionID: qb, QuestionVersion: 1, Points: 1}}
	fail("school B question despite teacher membership in both schools", foreign, draft.Revision)
	free := write
	free.Version.AccessType = assessment.AccessFree
	fail("free access", free, draft.Revision)
	visible := write
	visible.IsVisible = true
	fail("visibility", visible, draft.Revision)
	transfer := write
	transfer.OwnerType = assessment.OwnerPlatform
	transfer.OwnerUserID = ""
	transfer.AssignedTeacherID = ""
	fail("ownership transfer", transfer, draft.Revision)
	fail("stale revision", write, draft.Revision+1)
	exec(`UPDATE teaching_assignments SET status='revoked' WHERE school_id=$1`, schoolA)
	fail("revoked school A assignment despite school B still active", write, draft.Revision)
	exec(`UPDATE teaching_assignments SET status='active' WHERE school_id=$1`, schoolA)
	write.Version.Title = "Edited"
	edited, err := repo.Update(ctx, teacher, draft.ID, draft.Revision, write)
	if err != nil || edited.Revision != draft.Revision+1 || edited.Version.Title != "Edited" || edited.SchoolDraftSchoolID != schoolA || edited.IsVisible || edited.IsPublished {
		t.Fatalf("valid same-scope edit: %+v %v", edited, err)
	}
	if err = repo.PublishSchoolDraft(ctx, teacher, edited.ID, edited.Revision, assessment.OwnerTeacher, []string{classA}); err != nil {
		t.Fatal(err)
	}
	t.Log("school-bound draft edit: cross-school question, revoked assignment, private access, ownership, stale revision denied; same scope saved and class publication succeeds")
}
