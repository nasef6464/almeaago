package application

import (
	"context"
	"errors"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type stubRepo struct {
	page assessment.Page
	item assessment.Assessment
	can  bool
}

func (s *stubRepo) Create(context.Context, string, assessment.Write) (assessment.Assessment, error) {
	return s.item, nil
}
func (s *stubRepo) Update(context.Context, string, string, int, assessment.Write) (assessment.Assessment, error) {
	return s.item, nil
}
func (s *stubRepo) Get(context.Context, string) (assessment.Assessment, error) { return s.item, nil }
func (s *stubRepo) List(_ context.Context, q assessment.ListQuery) (assessment.Page, error) {
	s.page.Page = q.Page
	s.page.Limit = q.Limit
	return s.page, nil
}
func (s *stubRepo) SetWorkflow(context.Context, string, string, int, assessment.WorkflowStatus, string) (assessment.Assessment, error) {
	return s.item, nil
}
func (s *stubRepo) SetPublication(context.Context, string, string, int, bool) (assessment.Assessment, error) {
	return s.item, nil
}
func (s *stubRepo) SetVisibility(_ context.Context, _, _ string, rev int, visible bool) (assessment.Assessment, error) {
	if s.item.Revision != rev {
		return assessment.Assessment{}, assessment.ErrVersionConflict
	}
	s.item.IsVisible = visible
	s.item.Revision++
	return s.item, nil
}
func (s *stubRepo) CanAuthor(context.Context, string, string, string) (bool, error) {
	return s.can, nil
}

func admin() identity.User {
	return identity.User{ID: "00000000-0000-4000-8000-0000000000a1", Roles: []identity.Role{identity.RoleAdmin}}
}
func teacher() identity.User {
	return identity.User{ID: "00000000-0000-4000-8000-0000000000b1", Roles: []identity.Role{identity.RoleTeacher}}
}

func TestListBounds(t *testing.T) {
	s := NewService(&stubRepo{})
	if _, err := s.List(context.Background(), admin(), assessment.ListQuery{Limit: 101}); err != ErrInvalidInput {
		t.Fatalf("expected invalid input, got %v", err)
	}
	p, err := s.List(context.Background(), admin(), assessment.ListQuery{})
	if err != nil || p.Page != 1 || p.Limit != 50 {
		t.Fatalf("defaults not applied: %#v %v", p, err)
	}
}
func TestTeacherCreateNormalizesOwnershipAndRequiresScope(t *testing.T) {
	r := &stubRepo{can: true}
	s := NewService(r)
	w := assessment.Write{Code: "A-1", OwnerType: assessment.OwnerPlatform, Version: assessment.Version{Title: "Quiz", PathID: "00000000-0000-4000-8000-000000000001", SubjectID: "00000000-0000-4000-8000-000000000002", MaxAttempts: 3, PassingScore: 60}}
	if _, err := s.Create(context.Background(), teacher(), w); err != nil {
		t.Fatal(err)
	}
	r.can = false
	if _, err := s.Create(context.Background(), teacher(), w); err != ErrForbidden {
		t.Fatalf("expected forbidden, got %v", err)
	}
}
func TestTeacherCannotApprove(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000010"
	r := &stubRepo{item: assessment.Assessment{ID: id, OwnerType: assessment.OwnerTeacher, OwnerUserID: teacher().ID, WorkflowStatus: assessment.WorkflowPendingReview, Revision: 1}}
	s := NewService(r)
	if _, err := s.SetWorkflow(context.Background(), teacher(), id, 1, assessment.WorkflowApproved, ""); err == nil {
		t.Fatal("teacher approval must fail")
	}
}
func TestPublicationRequiresAdminApprovedAndQuestions(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000010"
	r := &stubRepo{item: assessment.Assessment{ID: id, WorkflowStatus: assessment.WorkflowApproved, Revision: 1}}
	s := NewService(r)
	if _, err := s.SetPublication(context.Background(), admin(), id, 1, true); err != ErrWorkflow {
		t.Fatalf("expected workflow failure, got %v", err)
	}
	r.item.Questions = []assessment.QuestionPlacement{{QuestionID: "00000000-0000-4000-8000-000000000020", QuestionVersion: 1, Points: 1}}
	if _, err := s.SetPublication(context.Background(), admin(), id, 1, true); err != nil {
		t.Fatal(err)
	}
}

func TestVisibilityRequiresAdminAndKeepsPublishedAssessment(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000010"
	r := &stubRepo{item: assessment.Assessment{ID: id, WorkflowStatus: assessment.WorkflowApproved, Revision: 2, IsPublished: true, IsVisible: true}}
	s := NewService(r)
	if _, err := s.SetVisibility(context.Background(), teacher(), id, 2, false); err != ErrForbidden {
		t.Fatalf("teacher must not change visibility: %v", err)
	}
	if _, err := s.SetVisibility(context.Background(), admin(), id, 0, false); err != ErrInvalidInput {
		t.Fatalf("revision is required: %v", err)
	}
	result, err := s.SetVisibility(context.Background(), admin(), id, 2, false)
	if err != nil || result.IsVisible || !result.IsPublished {
		t.Fatalf("hide must preserve publication: %+v %v", result, err)
	}
	if _, err := s.SetVisibility(context.Background(), admin(), id, 2, true); err != assessment.ErrVersionConflict {
		t.Fatalf("stale revision must conflict: %v", err)
	}
	result, err = s.SetVisibility(context.Background(), admin(), id, 3, true)
	if err != nil || !result.IsVisible || !result.IsPublished {
		t.Fatalf("show must preserve publication: %+v %v", result, err)
	}
	r.item.WorkflowStatus = assessment.WorkflowArchived
	if _, err := s.SetVisibility(context.Background(), admin(), id, 4, true); err != ErrWorkflow {
		t.Fatalf("archived assessment must not be changed: %v", err)
	}
}

func TestCreateRejectsDuplicateSectionIDs(t *testing.T) {
	s := NewService(&stubRepo{})
	const secID = "00000000-0000-4000-8000-000000000030"
	w := assessment.Write{Code: "Q", OwnerType: assessment.OwnerPlatform, Version: assessment.Version{Title: "محاكي", PathID: "00000000-0000-4000-8000-000000000001", MaxAttempts: 1, PassingScore: 60}, Sections: []assessment.Section{{ID: secID, Title: "أول", SortOrder: 1}, {ID: secID, Title: "ثان", SortOrder: 2}}}
	if _, err := s.Create(context.Background(), admin(), w); err != ErrInvalidInput {
		t.Fatalf("duplicate section IDs must be rejected: %v", err)
	}
}

func TestStrictMockCannotPublishWithoutCompleteSections(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000011"
	strict := true
	a := assessment.Assessment{ID: id, WorkflowStatus: assessment.WorkflowApproved, Revision: 1, Version: assessment.Version{Kind: assessment.KindMock, MockPresentationMode: "qiyas_strict", MockStrictSectionLock: &strict}, Sections: []assessment.Section{{ID: "s1", Title: "الأول"}, {ID: "s2", Title: "الثاني"}}, Questions: []assessment.QuestionPlacement{{QuestionID: "q1", SectionID: "s1"}}}
	repo := &stubRepo{item: a}
	service := NewService(repo)
	if _, err := service.SetPublication(context.Background(), admin(), id, 1, true); err != ErrWorkflow {
		t.Fatalf("empty section must not publish: %v", err)
	}
	repo.item.Questions = append(repo.item.Questions, assessment.QuestionPlacement{QuestionID: "q2", SectionID: ""})
	if _, err := service.SetPublication(context.Background(), admin(), id, 1, true); err != ErrWorkflow {
		t.Fatalf("unassigned question must not publish: %v", err)
	}
	repo.item.Questions[1].SectionID = "s2"
	if _, err := service.SetPublication(context.Background(), admin(), id, 1, true); err != nil {
		t.Fatalf("complete sections must publish: %v", err)
	}
}

func TestWorkflowRequiresQuestionsOnlyForReviewAndApproval(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000010"
	for _, tc := range []struct {
		from, to            assessment.WorkflowStatus
		hasQuestion, reject bool
	}{
		{assessment.WorkflowDraft, assessment.WorkflowPendingReview, false, true},
		{assessment.WorkflowRejected, assessment.WorkflowPendingReview, false, true},
		{assessment.WorkflowPendingReview, assessment.WorkflowApproved, false, true},
		{assessment.WorkflowPendingReview, assessment.WorkflowDraft, false, false},
		{assessment.WorkflowPendingReview, assessment.WorkflowRejected, false, false},
		{assessment.WorkflowDraft, assessment.WorkflowArchived, false, false},
		{assessment.WorkflowDraft, assessment.WorkflowPendingReview, true, false},
		{assessment.WorkflowPendingReview, assessment.WorkflowApproved, true, false},
	} {
		item := assessment.Assessment{ID: id, WorkflowStatus: tc.from, Revision: 1}
		if tc.hasQuestion {
			item.Questions = []assessment.QuestionPlacement{{QuestionID: "00000000-0000-4000-8000-000000000020", QuestionVersion: 1, Points: 1}}
		}
		notes := ""
		if tc.to == assessment.WorkflowRejected {
			notes = "راجع صياغة الأسئلة"
		}
		_, err := NewService(&stubRepo{item: item}).SetWorkflow(context.Background(), admin(), id, 1, tc.to, notes)
		if (tc.reject && err != ErrQuestionsRequired) || (!tc.reject && err != nil) {
			t.Errorf("%s to %s (question=%t): got %v, reject=%t", tc.from, tc.to, tc.hasQuestion, err, tc.reject)
		}
	}
}

func TestRejectingAssessmentRequiresReviewerNotes(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000013"
	r := &stubRepo{item: assessment.Assessment{ID: id, OwnerType: assessment.OwnerPlatform, WorkflowStatus: assessment.WorkflowPendingReview, Revision: 1, Questions: []assessment.QuestionPlacement{{QuestionID: "00000000-0000-4000-8000-000000000020", QuestionVersion: 1, Points: 1}}}}
	s := NewService(r)
	for _, notes := range []string{"", "   "} {
		if _, err := s.SetWorkflow(context.Background(), admin(), id, 1, assessment.WorkflowRejected, notes); err != ErrReviewNotesRequired {
			t.Fatalf("rejecting without reviewer notes (%q) must fail with ErrReviewNotesRequired, got %v", notes, err)
		}
	}
	if _, err := s.SetWorkflow(context.Background(), admin(), id, 1, assessment.WorkflowRejected, "راجع صياغة السؤال الثاني"); err != nil {
		t.Fatalf("rejecting with reviewer notes must succeed: %v", err)
	}
}

func TestAssessmentListRejectsInvalidMockCategory(t *testing.T) {
	admin := identity.User{Roles: []identity.Role{identity.RoleAdmin}}
	q := assessment.ListQuery{MockCategory: "unknown", Kind: assessment.KindMock}
	if err := normalizeList(admin, &q); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid mock category passed: %v", err)
	}
	q = assessment.ListQuery{MockCategory: "specialized", Kind: assessment.KindMock}
	if err := normalizeList(admin, &q); err != nil {
		t.Fatalf("specialized mock filter rejected: %v", err)
	}
}

// canPublish/manageAssessments never let a trainer publish (or unpublish)
// their own approved assessment; publication stays an admin action.
func TestTrainerCannotPublishOwnApprovedAssessment(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000010"
	r := &stubRepo{item: assessment.Assessment{
		ID: id, OwnerType: assessment.OwnerTeacher, OwnerUserID: teacher().ID,
		AssignedTeacherID: teacher().ID, WorkflowStatus: assessment.WorkflowApproved, Revision: 1,
		Questions: []assessment.QuestionPlacement{{QuestionID: "00000000-0000-4000-8000-000000000020", QuestionVersion: 1, Points: 1}},
	}}
	s := NewService(r)
	if _, err := s.SetPublication(context.Background(), teacher(), id, 1, true); err != ErrForbidden {
		t.Fatalf("trainer publish must be forbidden: %v", err)
	}
	r.item.IsPublished = true
	if _, err := s.SetPublication(context.Background(), teacher(), id, 1, false); err != ErrForbidden {
		t.Fatalf("trainer unpublish must be forbidden: %v", err)
	}
}
