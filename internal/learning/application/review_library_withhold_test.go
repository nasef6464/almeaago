package application

import (
	"context"
	"testing"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestReviewLibraryWithholdsSolutionBeforeDueRetryAndNeverReturnsVideoURL(t *testing.T) {
	now := time.Now().UTC()
	correct := 1
	dueCard := learning.ReviewCard{
		ID: "card-due", QuestionID: "q-due", QuestionVersion: 1,
		PathID: "path-1", SubjectID: "subject-1", HasMistake: true,
		NextReviewAt: now.Add(-time.Minute),
	}
	futureCard := learning.ReviewCard{
		ID: "card-future", QuestionID: "q-future", QuestionVersion: 1,
		PathID: "path-1", SubjectID: "subject-1", SavedForReview: true,
		NextReviewAt: now.Add(48 * time.Hour),
	}
	repo := &repoStub{cards: []learning.ReviewCard{dueCard, futureCard}}
	reader := &questionReaderStub{rows: []question.ReviewProjection{
		{
			ID: "q-due", Version: 1, QuestionType: question.QuestionMCQ, TextContent: "س1",
			CorrectOptionIndex: &correct, Explanation: "شرح سري", Hint: "تلميح", SolvingStrategy: "استراتيجية", VideoURL: "https://video.example/due",
		},
		{
			ID: "q-future", Version: 1, QuestionType: question.QuestionMCQ, TextContent: "س2",
			CorrectOptionIndex: &correct, Explanation: "شرح متاح", Hint: "تلميح", SolvingStrategy: "استراتيجية", VideoURL: "https://video.example/future",
		},
	}}
	page, err := NewService(repo, reader).ReviewLibrary(context.Background(), learner("student-1"), learning.ReviewAll, "path-1", "subject-1", 1, 20)
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(page.Items))
	}
	dueQ := page.Items[0].Question
	if dueQ.CorrectOptionIndex != nil || dueQ.Explanation != "" || dueQ.Hint != "" || dueQ.SolvingStrategy != "" || dueQ.VideoURL != "" {
		t.Fatalf("due review card leaked solution before retry: %+v", dueQ)
	}
	futureQ := page.Items[1].Question
	if futureQ.CorrectOptionIndex == nil || *futureQ.CorrectOptionIndex != 1 || futureQ.Explanation != "شرح متاح" {
		t.Fatalf("non-due study card should retain solution fields: %+v", futureQ)
	}
	if futureQ.VideoURL != "" {
		t.Fatalf("ReviewLibrary must not return unused VideoURL: %+v", futureQ.VideoURL)
	}
}
