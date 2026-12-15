package application

import (
	"context"
	"errors"
	"fmt"
	"testing"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type classroomListStub struct {
	subjectID string
	search    string
	skillID   string
	page      int
	limit     int
}

func (s *classroomListStub) ClassroomList(
	_ context.Context, subjectID, search, skillID string, page, limit int,
) (question.ClassroomQuestionPage, error) {
	s.subjectID, s.search, s.skillID, s.page, s.limit = subjectID, search, skillID, page, limit
	return question.ClassroomQuestionPage{Items: []question.ClassroomQuestionSummary{}, Page: page, Limit: limit}, nil
}
func (s *classroomListStub) ClassroomBatch(context.Context, []string, string) ([]question.ClassroomQuestion, error) {
	return nil, nil
}
func (s *classroomListStub) ClassroomBatchByRefs(_ context.Context, refs []question.ReviewRef) ([]question.ClassroomQuestion, error) {
	out := make([]question.ClassroomQuestion, 0, len(refs))
	correct := 0
	for _, ref := range refs {
		out = append(out, question.ClassroomQuestion{
			ID: ref.QuestionID, Version: ref.Version, QuestionType: question.QuestionMCQ,
			CorrectOptionIndex: &correct,
			Options:            []question.Option{{Index: 0, Text: "a"}},
		})
	}
	return out, nil
}

func TestClassroomReaderListPassesSkillFilterWithBoundedLimit(t *testing.T) {
	stub := &classroomListStub{}
	reader := NewClassroomReader(stub)
	subjectID := "11111111-1111-4111-8111-111111111111"
	skillID := "22222222-2222-4222-8222-222222222222"

	if _, err := reader.List(context.Background(), subjectID, "", skillID, 1, 30); err != nil {
		t.Fatal(err)
	}
	if stub.skillID != skillID || stub.subjectID != subjectID || stub.limit != 30 {
		t.Fatalf("filter not passed through: %+v", stub)
	}
	if _, err := reader.List(context.Background(), subjectID, "", "not-a-uuid", 1, 30); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid skill id error = %v, want ErrInvalidInput", err)
	}
	if _, err := reader.List(context.Background(), subjectID, "", skillID, 1, 500); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("oversized limit error = %v, want ErrInvalidInput (bounded picker)", err)
	}
	if _, err := reader.List(context.Background(), subjectID, "", "", 0, 0); err != nil {
		t.Fatal(err)
	}
	if stub.page != 1 || stub.limit != 30 {
		t.Fatalf("defaults page/limit = %d/%d, want 1/30", stub.page, stub.limit)
	}
}

// A long batch session keeps all published questions visible, so resolving
// more than the old 50 refs must work while staying bounded.
func TestClassroomReaderResolveRefsAllowsLongBatchSession(t *testing.T) {
	reader := NewClassroomReader(&classroomListStub{})
	refs := make([]question.ReviewRef, 0, 70)
	for i := 0; i < 70; i++ {
		refs = append(refs, question.ReviewRef{
			QuestionID: fmt.Sprintf("33333333-3333-4333-8333-%012d", i), Version: 1,
		})
	}
	rows, err := reader.ResolveRefs(context.Background(), refs)
	if err != nil || len(rows) != 70 {
		t.Fatalf("ResolveRefs(70) = %d rows, err %v", len(rows), err)
	}
	// Exact compatibility with the append cap: a session filled to
	// MaxSessionQuestions still resolves; one ref more fails.
	atCap := make([]question.ReviewRef, 0, realtime.MaxSessionQuestions)
	for i := 0; i < realtime.MaxSessionQuestions; i++ {
		atCap = append(atCap, question.ReviewRef{
			QuestionID: fmt.Sprintf("33333333-3333-4333-8333-%012d", i), Version: 1,
		})
	}
	rows, err = reader.ResolveRefs(context.Background(), atCap)
	if err != nil || len(rows) != realtime.MaxSessionQuestions {
		t.Fatalf("ResolveRefs(at cap %d) = %d rows, err %v", realtime.MaxSessionQuestions, len(rows), err)
	}
	tooMany := append(append([]question.ReviewRef{}, atCap...), question.ReviewRef{
		QuestionID: "33333333-3333-4333-8333-000000000999", Version: 1,
	})
	if _, err := reader.ResolveRefs(context.Background(), tooMany); err == nil {
		t.Fatal("ResolveRefs above the session cap must fail")
	}
}
