package application

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// Due review practice is a pre-attempt payload: per the student question
// contract it must carry no key, explanation, hint, solving strategy or
// solution video. Secrets arrive only in the post-answer result.
func TestReviewPracticeDoesNotLeakSolutionVideo(t *testing.T) {
	now := time.Now().UTC()
	repo := &repoStub{dueCards: []learning.ReviewCard{{
		ID: "card-1", QuestionID: "question-1", QuestionVersion: 2,
		PathID: "path-1", SubjectID: "subject-1", ReviewType: "error_recovery",
		NextReviewAt: now.Add(-time.Minute), UpdatedAt: now,
	}}}
	correct := 1
	reader := &questionReaderStub{rows: []question.ReviewProjection{{
		ID: "question-1", Version: 2, QuestionType: question.QuestionMCQ,
		TextContent: "٢ + ٢ = ؟", CorrectOptionIndex: &correct,
		Explanation: "الإجابة أربعة", Hint: "اجمع", SolvingStrategy: "جمع مباشر",
		VideoURL: "https://videos.example/solution-secret",
		Options:  []question.Option{{Index: 0, Text: "٣"}, {Index: 1, Text: "٤"}},
	}}}

	page, err := NewService(repo, reader).ReviewPractice(
		context.Background(), learner("student-1"), learning.ReviewMistakes,
		"path-1", "subject-1", 1, 20,
	)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(page)
	if err != nil {
		t.Fatal(err)
	}
	payload := string(raw)
	for _, secret := range []string{
		"videoUrl", "solution-secret", "correctOptionIndex",
		"الإجابة أربعة", "اجمع", "جمع مباشر",
	} {
		if strings.Contains(payload, secret) {
			t.Fatalf("practice payload leaked %q: %s", secret, payload)
		}
	}
}
