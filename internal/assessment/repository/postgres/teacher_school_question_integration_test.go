package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// A teacher with an active teaching assignment may save an assessment that
// embeds an approved question owned by that same school for the assigned
// subject and path. Another school's question and an unapproved school
// question stay rejected, and reviewer notes survive a later transition
// that carries no new notes (resubmission must not erase the rejection
// reason the author still has to fix).
func TestTeacherSavesApprovedSchoolQuestionAndReviewerNotesSurviveResubmission(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	for _, table := range []string{
		"users", "user_roles", "schools", "school_memberships", "classes",
		"teaching_assignments", "paths", "subjects", "questions",
		"question_versions", "assessments", "assessment_versions",
		"assessment_sections", "assessment_version_questions", "audit_logs",
		"content_trainer_path_scopes", "content_trainer_subject_scopes",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}

	const (
		teacherID        = "21000000-0000-4000-8000-000000000001"
		adminID          = "21000000-0000-4000-8000-000000000002"
		schoolA          = "21000000-0000-4000-8000-000000000011"
		schoolB          = "21000000-0000-4000-8000-000000000012"
		classA           = "21000000-0000-4000-8000-000000000021"
		pathID           = "21000000-0000-4000-8000-000000000031"
		subjectID        = "21000000-0000-4000-8000-000000000032"
		otherSubjID      = "21000000-0000-4000-8000-000000000033"
		qSchoolA         = "21000000-0000-4000-8000-000000000041"
		qSchoolB         = "21000000-0000-4000-8000-000000000042"
		qSchoolADft      = "21000000-0000-4000-8000-000000000043"
		qOtherSubj       = "21000000-0000-4000-8000-000000000044"
		qPlatformOther   = "21000000-0000-4000-8000-000000000045"
		qPlatformDraft   = "21000000-0000-4000-8000-000000000046"
		qPlatformSame    = "21000000-0000-4000-8000-000000000047"
		otherPathID      = "21000000-0000-4000-8000-000000000048"
		foreignSubjectID = "21000000-0000-4000-8000-000000000049"
		qForeignPath     = "21000000-0000-4000-8000-000000000050"
	)
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id, email, name, password_hash, status) VALUES
			($1::uuid, 'teacher-merge1@example.invalid', 'Teacher', 'x', 'active'),
			($2::uuid, 'admin-merge1@example.invalid', 'Admin', 'x', 'active')`, []any{teacherID, adminID}},
		{`INSERT INTO user_roles(user_id, role) VALUES ($1::uuid, 'teacher'), ($2::uuid, 'admin')`, []any{teacherID, adminID}},
		{`INSERT INTO schools(id, code, name, status) VALUES
			($1::uuid, 'M1-A', 'School A', 'active'), ($2::uuid, 'M1-B', 'School B', 'active')`, []any{schoolA, schoolB}},
		{`INSERT INTO classes(id, school_id, code, name, status) VALUES ($1::uuid, $2::uuid, 'M1-C', 'Class', 'active')`, []any{classA, schoolA}},
		{`INSERT INTO school_memberships(school_id, user_id, role, status) VALUES ($1::uuid, $2::uuid, 'teacher', 'active')`, []any{schoolA, teacherID}},
		{`INSERT INTO paths(id, code, name, status) VALUES ($1::uuid, 'M1-P', 'Path', 'active')`, []any{pathID}},
		{`INSERT INTO subjects(id, path_id, code, name, status) VALUES
			($1::uuid, $3::uuid, 'M1-S', 'Subject', 'active'),
			($2::uuid, $3::uuid, 'M1-S2', 'Other subject', 'active')`, []any{subjectID, otherSubjID, pathID}},
		{`INSERT INTO teaching_assignments(school_id, teacher_id, class_id, subject_id, status)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'active')`, []any{schoolA, teacherID, classA, subjectID}},
		{`INSERT INTO questions(id, question_code, current_version, workflow_status, owner_type, owner_id, path_id, subject_id) VALUES
			($1::uuid, 'M1-Q-A', 1, 'approved', 'school', $5::uuid, $7::uuid, $8::uuid),
			($2::uuid, 'M1-Q-B', 1, 'approved', 'school', $6::uuid, $7::uuid, $8::uuid),
			($3::uuid, 'M1-Q-DRAFT', 1, 'draft', 'school', $5::uuid, $7::uuid, $8::uuid),
			($4::uuid, 'M1-Q-OTHER-SUBJ', 1, 'approved', 'school', $5::uuid, $7::uuid, $9::uuid)`,
			[]any{qSchoolA, qSchoolB, qSchoolADft, qOtherSubj, schoolA, schoolB, pathID, subjectID, otherSubjID}},
		{`INSERT INTO question_versions(question_id, version, question_type, text_content, correct_option_index) VALUES
			($1::uuid, 1, 'mcq', 'a', 0), ($2::uuid, 1, 'mcq', 'b', 0),
			($3::uuid, 1, 'mcq', 'draft', 0), ($4::uuid, 1, 'mcq', 'other', 0)`,
			[]any{qSchoolA, qSchoolB, qSchoolADft, qOtherSubj}},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	if _, err := db.Exec(ctx, `INSERT INTO paths(id,code,name,status) VALUES ($1::uuid,'M1-P2','Other path','active')`, otherPathID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO subjects(id,path_id,code,name,status) VALUES ($1::uuid,$2::uuid,'M1-P2-S','Foreign subject','active')`, foreignSubjectID, otherPathID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO questions(id,question_code,current_version,workflow_status,owner_type,path_id,subject_id) VALUES ($1::uuid,'M1-PLATFORM-OTHER',1,'approved','platform',$5::uuid,$6::uuid),($2::uuid,'M1-PLATFORM-DRAFT',1,'draft','platform',$5::uuid,$7::uuid),($3::uuid,'M1-PLATFORM-SAME',1,'approved','platform',$5::uuid,$7::uuid),($4::uuid,'M1-FOREIGN-PATH',1,'approved','platform',$8::uuid,$9::uuid)`, qPlatformOther, qPlatformDraft, qPlatformSame, qForeignPath, pathID, otherSubjID, subjectID, otherPathID, foreignSubjectID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ($1::uuid,1,'mcq','other subject',0),($2::uuid,1,'mcq','draft',0),($3::uuid,1,'mcq','same',0),($4::uuid,1,'mcq','foreign path',0)`, qPlatformOther, qPlatformDraft, qPlatformSame, qForeignPath); err != nil {
		t.Fatal(err)
	}

	repo := New(db, operationspg.NewAuditWriter())

	can, err := repo.CanAuthor(ctx, teacherID, pathID, subjectID)
	if err != nil {
		t.Fatal(err)
	}
	if !can {
		t.Fatal("teacher with an active assignment for the subject must be able to author")
	}
	canOther, err := repo.CanAuthor(ctx, teacherID, pathID, otherSubjID)
	if err != nil {
		t.Fatal(err)
	}
	if canOther {
		t.Fatal("teacher must not author for a subject without an assignment or trainer scope")
	}

	makeWrite := func(code, questionID string) assessment.Write {
		return assessment.Write{
			Code:              code,
			OwnerType:         assessment.OwnerTeacher,
			OwnerUserID:       teacherID,
			AssignedTeacherID: teacherID,
			Version: assessment.Version{
				Title: code, PathID: pathID, SubjectID: subjectID,
				Kind: assessment.KindNormal, AccessType: assessment.AccessPrivate,
				NormalMode: assessment.ModeExam, MaxAttempts: 1, PassingScore: 50,
				OptionLayout: "auto", Presentation: []byte(`{}`),
			},
			Questions: []assessment.QuestionPlacement{{QuestionID: questionID, QuestionVersion: 1, SortOrder: 0, Points: 1}},
		}
	}

	// An assigned teacher may edit content without taking ownership of a platform draft.
	svc := assessmentapp.NewService(repo)
	platformWrite := makeWrite("M1-PLATFORM-ASSIGNED", qSchoolA)
	platformWrite.OwnerType = assessment.OwnerPlatform
	platformWrite.OwnerUserID = ""
	platformWrite.AssignedTeacherID = teacherID
	platformWrite.Questions = nil
	platform, err := repo.Create(ctx, adminID, platformWrite)
	if err != nil {
		t.Fatal(err)
	}
	platformWrite.Version.Title = "Changed by assigned staff"
	body, err := json.Marshal(map[string]any{"expectedRevision": platform.Revision, "code": platform.Code, "ownerType": "platform", "assignedTeacherId": teacherID, "version": platformWrite.Version, "sections": []any{}, "questions": []any{}})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPatch, "/"+platform.ID, bytes.NewReader(body))
	req.Header.Set("X-CSRF-Token", "test-csrf")
	res := httptest.NewRecorder()
	assessmenthttp.New(svc, selfQuizTestAuth{user: identity.User{ID: teacherID, Roles: []identity.Role{identity.RoleTeacher}}}).ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("assigned edit status=%d body=%s", res.Code, res.Body.String())
	}
	after, err := repo.Get(ctx, platform.ID)
	if err != nil {
		t.Fatal(err)
	}
	if after.OwnerType != assessment.OwnerPlatform || after.OwnerUserID != "" || after.AssignedTeacherID != teacherID {
		t.Fatalf("assigned edit transferred ownership: %s", after.OwnerType)
	}
	if after.Version.Title != "Changed by assigned staff" {
		t.Fatal("edit did not persist")
	}
	// Assigned editor's new question references must satisfy both the
	// platform owner and the teacher's own permission, not either alone.
	platformWrite.Questions = []assessment.QuestionPlacement{{QuestionID: qPlatformDraft, QuestionVersion: 1, Points: 1}}
	if _, err := svc.Update(ctx, identity.User{ID: teacherID, Roles: []identity.Role{identity.RoleTeacher}}, platform.ID, after.Revision, platformWrite); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("assigned teacher could add unpublished platform question: %v", err)
	}
	platformWrite.Questions = []assessment.QuestionPlacement{{QuestionID: qSchoolA, QuestionVersion: 1, Points: 1}}
	if _, err := svc.Update(ctx, identity.User{ID: teacherID, Roles: []identity.Role{identity.RoleTeacher}}, platform.ID, after.Revision, platformWrite); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("assigned teacher could place private school question into platform assessment: %v", err)
	}
	platformWrite.Questions = []assessment.QuestionPlacement{{QuestionID: qPlatformSame, QuestionVersion: 1, Points: 1}}
	if updated, err := svc.Update(ctx, identity.User{ID: teacherID, Roles: []identity.Role{identity.RoleTeacher}}, platform.ID, after.Revision, platformWrite); err != nil || updated.OwnerType != assessment.OwnerPlatform {
		t.Fatalf("valid assigned edit failed: %v owner=%s", err, updated.OwnerType)
	}

	// Ordinary subject assessments cannot pull approved questions from a
	// different subject or path just because they have no section ID.
	for code, qid := range map[string]string{"M1-PLATFORM-WRONG-SUBJECT": qPlatformOther, "M1-PLATFORM-WRONG-PATH": qForeignPath} {
		if _, err := repo.Create(ctx, teacherID, makeWrite(code, qid)); !errors.Is(err, assessment.ErrConflict) {
			t.Fatalf("%s bypassed exact subject/path: %v", code, err)
		}
	}

	// Subject-scoped teacher cannot use an otherwise-authorized mock base
	// subject to sneak a different subject section into its path.
	mockWrite := makeWrite("M1-MOCK-OTHER-SUBJECT", qPlatformOther)
	mockWrite.Version.Kind = assessment.KindMock
	mockWrite.Version.NormalMode = ""
	strict, target := true, 80.0
	mockWrite.Version.MockCategory, mockWrite.Version.MockTargetScore, mockWrite.Version.MockStrictSectionLock, mockWrite.Version.MockPresentationMode = "qudrat", &target, &strict, "qiyas_strict"
	mockWrite.Questions = nil
	mockWrite.Sections = []assessment.Section{{Title: "Unauthorised subject", SubjectID: otherSubjID, Domain: "general"}}
	if _, err := svc.Create(ctx, identity.User{ID: teacherID, Roles: []identity.Role{identity.RoleTeacher}}, mockWrite); !errors.Is(err, assessmentapp.ErrForbidden) {
		t.Fatalf("subject-scoped teacher authored foreign section: %v", err)
	}

	created, err := repo.Create(ctx, teacherID, makeWrite("M1-OK-SCHOOL-Q", qSchoolA))
	if err != nil {
		t.Fatalf("teacher must save an approved question from the assigned school: %v", err)
	}
	for code, questionID := range map[string]string{
		"M1-BAD-OTHER-SCHOOL": qSchoolB,
		"M1-BAD-DRAFT":        qSchoolADft,
		"M1-BAD-OTHER-SUBJ":   qOtherSubj,
	} {
		if _, err := repo.Create(ctx, teacherID, makeWrite(code, questionID)); !errors.Is(err, assessment.ErrConflict) {
			t.Fatalf("%s must be rejected with ErrConflict, got %v", code, err)
		}
	}

	// Reviewer notes: rejection stores them, resubmission without new
	// notes keeps them visible to the author.
	pending, err := repo.SetWorkflow(ctx, teacherID, created.ID, created.Revision, assessment.WorkflowPendingReview, "")
	if err != nil {
		t.Fatal(err)
	}
	rejected, err := repo.SetWorkflow(ctx, adminID, created.ID, pending.Revision, assessment.WorkflowRejected, "راجع صياغة السؤال")
	if err != nil {
		t.Fatal(err)
	}
	if rejected.ReviewerNotes != "راجع صياغة السؤال" {
		t.Fatalf("rejection notes not stored: %q", rejected.ReviewerNotes)
	}
	resubmitted, err := repo.SetWorkflow(ctx, teacherID, created.ID, rejected.Revision, assessment.WorkflowPendingReview, "")
	if err != nil {
		t.Fatal(err)
	}
	if resubmitted.ReviewerNotes != "راجع صياغة السؤال" {
		t.Fatalf("resubmission erased reviewer notes: %q", resubmitted.ReviewerNotes)
	}
}
