package postgres

import (
	"strings"
	"testing"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestQuestionTeacherScopeIncludesCanonicalTrainerTaxonomyScope(t *testing.T) {
	clauses, args := buildListFilters(question.ListQuery{TeacherScopeUserID: "teacher-1"})
	where := strings.Join(clauses, " AND ")
	if !strings.Contains(where, "assigned_teacher_id") || !strings.Contains(where, "owner_id") {
		t.Fatalf("missing owner/assignment scope: %s", where)
	}
	if !strings.Contains(where, "content_trainer_path_scopes") || !strings.Contains(where, "content_trainer_subject_scopes") {
		t.Fatalf("missing canonical trainer taxonomy scope: %s", where)
	}
	if len(args) != 1 || args[0] != "teacher-1" {
		t.Fatalf("unexpected args: %#v", args)
	}
}

func TestQuestionPrevalidatedTeacherScopeSkipsPlatformTaxonomyTables(t *testing.T) {
	clauses, args := buildListFilters(question.ListQuery{
		TeacherScopeUserID:       "teacher-1",
		TeacherScopePrevalidated: true,
	})
	where := strings.Join(clauses, " AND ")
	if !strings.Contains(where, "assigned_teacher_id") || !strings.Contains(where, "owner_id") {
		t.Fatalf("missing owner/assignment scope: %s", where)
	}
	if strings.Contains(where, "content_trainer_path_scopes") || strings.Contains(where, "content_trainer_subject_scopes") {
		t.Fatalf("prevalidated exact scope must not re-impose platform-only taxonomy scope: %s", where)
	}
	if len(args) != 1 || args[0] != "teacher-1" {
		t.Fatalf("unexpected args: %#v", args)
	}
}

func TestTeacherPickerFilterIsApprovedSchoolPlatformAndOwnOnly(t *testing.T) {
	clauses, args := buildListFilters(question.ListQuery{
		TeacherPickerUserID: "teacher-1", Search: "needle",
		PathID: "path-1", SubjectID: "subject-1",
	})
	where := strings.Join(clauses, " AND ")
	for _, want := range []string{
		"q.workflow_status='approved'", "q.owner_type='platform'",
		"q.owner_type='teacher'", "q.owner_type='school'",
		"teaching_assignments", "ta.subject_id=q.subject_id",
		"subject.path_id=q.path_id", "sm.role='teacher'",
	} {
		if !strings.Contains(where, want) {
			t.Fatalf("picker filter missing %q: %s", want, where)
		}
	}
	if strings.Contains(where, "qv.explanation ILIKE") {
		t.Fatalf("picker search must not probe explanations: %s", where)
	}
	if len(args) != 4 {
		t.Fatalf("unexpected picker args: %#v", args)
	}
}
