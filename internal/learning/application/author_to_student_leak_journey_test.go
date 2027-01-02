package application

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	discoveryapp "github.com/nasef6464/almeaago/internal/discovery/application"
	discovery "github.com/nasef6464/almeaago/internal/discovery/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// Author-to-student leak journey on one authored question carrying every
// solution field plus a reading passage. Before the student's (re)attempt —
// the due state — no student payload may carry the answer key, explanation,
// hint, solving strategy or solution video; the passage is part of the stem
// and must stay visible so the question remains answerable. The non-due
// state is post-attempt study material: key/explanation/hint/strategy are
// intentionally present there (see review_library_withhold_test.go), but the
// solution video is never delivered by the review library. The published
// question GET presenter is covered in
// internal/questionbank/transport/http/learner_get_leak_journey_test.go.
const (
	journeyStem        = "JOURNEY_STEM ما ناتج العملية؟"
	journeyPassage     = "JOURNEY_PASSAGE قطعة الاستيعاب المرافقة للسؤال"
	journeyExplanation = "JOURNEY_SECRET_EXPLANATION"
	journeyHint        = "JOURNEY_SECRET_HINT"
	journeyStrategy    = "JOURNEY_SECRET_STRATEGY"
	journeyVideo       = "https://videos.example/JOURNEY_SECRET_VIDEO"
)

var journeySecrets = []string{journeyExplanation, journeyHint, journeyStrategy, journeyVideo}

func journeyProjection(id string) question.ReviewProjection {
	correct := 1
	return question.ReviewProjection{
		ID: id, Version: 3, QuestionType: question.QuestionMCQ,
		TextContent: journeyStem, Passage: journeyPassage,
		CorrectOptionIndex: &correct,
		Explanation:        journeyExplanation,
		Hint:               journeyHint,
		SolvingStrategy:    journeyStrategy,
		VideoURL:           journeyVideo,
		Options: []question.Option{
			{Index: 0, Text: "خيار أول"}, {Index: 1, Text: "خيار ثانٍ"},
		},
	}
}

func journeyJSON(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func assertNoJourneySecrets(t *testing.T, surface, payload string) {
	t.Helper()
	for _, secret := range journeySecrets {
		if strings.Contains(payload, secret) {
			t.Errorf("%s leaked %q before attempt: %s", surface, secret, payload)
		}
	}
	if strings.Contains(payload, `"correctOptionIndex"`) {
		t.Errorf("%s leaked answer-key field before attempt: %s", surface, payload)
	}
}

func TestAuthorToStudentLeakJourney(t *testing.T) {
	now := time.Now().UTC()
	dueCard := learning.ReviewCard{
		ID: "card-due", QuestionID: "q-journey", QuestionVersion: 3,
		PathID: "path-1", SubjectID: "subject-1", HasMistake: true,
		NextReviewAt: now.Add(-time.Minute), UpdatedAt: now,
	}
	futureCard := learning.ReviewCard{
		ID: "card-future", QuestionID: "q-journey", QuestionVersion: 3,
		PathID: "path-1", SubjectID: "subject-1", SavedForReview: true,
		NextReviewAt: now.Add(48 * time.Hour), UpdatedAt: now,
	}
	reader := &questionReaderStub{rows: []question.ReviewProjection{journeyProjection("q-journey")}}
	student := learner("student-1")
	ctx := context.Background()

	t.Run("review library due withholds, non-due studies, video never", func(t *testing.T) {
		repo := &repoStub{cards: []learning.ReviewCard{dueCard, futureCard}}
		page, err := NewService(repo, reader).ReviewLibrary(ctx, student, learning.ReviewAll, "path-1", "subject-1", 1, 20)
		if err != nil {
			t.Fatal(err)
		}
		if len(page.Items) != 2 {
			t.Fatalf("expected 2 items, got %d", len(page.Items))
		}
		duePayload := journeyJSON(t, page.Items[0])
		assertNoJourneySecrets(t, "review library (due)", duePayload)
		if !strings.Contains(duePayload, journeyPassage) || !strings.Contains(duePayload, journeyStem) {
			t.Errorf("due library item must keep stem and passage: %s", duePayload)
		}
		// Positive control: non-due is post-attempt study material.
		studyPayload := journeyJSON(t, page.Items[1])
		for _, want := range []string{journeyExplanation, journeyHint, journeyStrategy, journeyPassage, `"correctOptionIndex":1`} {
			if !strings.Contains(studyPayload, want) {
				t.Errorf("non-due study item should retain %q: %s", want, studyPayload)
			}
		}
		if strings.Contains(studyPayload, journeyVideo) {
			t.Errorf("review library must never deliver solution video: %s", studyPayload)
		}
	})

	t.Run("flashcards source payload cannot reveal due answer on flip", func(t *testing.T) {
		// FlashcardsTab consumes reviewLibrary('all', ...) items directly;
		// the due flip path is server-graded, so the payload itself must
		// carry neither key nor explanation to reveal.
		repo := &repoStub{cards: []learning.ReviewCard{dueCard}}
		page, err := NewService(repo, reader).ReviewLibrary(ctx, student, learning.ReviewAll, "path-1", "subject-1", 1, 20)
		if err != nil {
			t.Fatal(err)
		}
		if len(page.Items) != 1 {
			t.Fatalf("expected 1 item, got %d", len(page.Items))
		}
		q := page.Items[0].Question
		if q.CorrectOptionIndex != nil || q.Explanation != "" || q.Hint != "" || q.SolvingStrategy != "" || q.VideoURL != "" {
			t.Fatalf("flashcards due payload carries revealable solution: %+v", q)
		}
		if q.Passage != journeyPassage || len(q.Options) != 2 {
			t.Fatalf("flashcards due payload lost stem material: %+v", q)
		}
	})

	t.Run("review practice due payload is clean and keeps passage", func(t *testing.T) {
		repo := &repoStub{dueCards: []learning.ReviewCard{dueCard}}
		page, err := NewService(repo, reader).ReviewPractice(ctx, student, learning.ReviewMistakes, "path-1", "subject-1", 1, 20)
		if err != nil {
			t.Fatal(err)
		}
		payload := journeyJSON(t, page)
		assertNoJourneySecrets(t, "review practice", payload)
		if strings.Contains(payload, "videoUrl") {
			t.Errorf("review practice payload must not carry a videoUrl field: %s", payload)
		}
		if !strings.Contains(payload, journeyPassage) || !strings.Contains(payload, journeyStem) {
			t.Errorf("review practice must keep stem and passage: %s", payload)
		}
	})

	t.Run("ai tutor all help levels on due card leak nothing", func(t *testing.T) {
		learningReader := &repoStub{card: dueCard}
		svc := aiapp.NewService(&journeyAIRepo{}, learningReader, reader, nil, aiapp.Config{})
		for _, level := range []ai.HelpLevel{ai.HelpHint, ai.HelpStrongerHint, ai.HelpConcept, ai.HelpSteps, ai.HelpFollowUp} {
			out, err := svc.QuestionAssist(ctx, student, ai.QuestionAssistInput{
				ReviewCardID: dueCard.ID, HelpLevel: level, BoardMode: "storyboard_v2",
			})
			if err != nil {
				t.Fatalf("level %s: %v", level, err)
			}
			payload := journeyJSON(t, out)
			for _, secret := range journeySecrets {
				if strings.Contains(payload, secret) {
					t.Errorf("ai tutor level %s leaked %q: %s", level, secret, payload)
				}
			}
			if (level == ai.HelpSteps || level == ai.HelpFollowUp) && out.Storyboard != nil {
				t.Errorf("ai tutor level %s on due card must omit storyboard", level)
			}
		}
	})

	t.Run("public search preview carries title only", func(t *testing.T) {
		svc := discoveryapp.NewService(&journeyContentReader{}, &journeyQuestionReader{})
		payload, err := svc.Search(ctx, discovery.Query{Q: "JOURNEY_STEM", Type: "question", Limit: 20})
		if err != nil {
			t.Fatal(err)
		}
		raw := journeyJSON(t, payload)
		assertNoJourneySecrets(t, "public search", raw)
		if strings.Contains(raw, journeyPassage) {
			t.Errorf("public search preview must not carry the passage: %s", raw)
		}
		if len(payload.Results.Questions) != 1 || !strings.Contains(raw, journeyStem) {
			t.Errorf("public search should return the stem title preview: %s", raw)
		}
	})
}

// journeyAIRepo implements only the AI repository calls QuestionAssist makes
// on this path; the embedded nil interface fails loudly if that changes. It
// deliberately does not implement the provider-budget store, so generation
// takes the trusted-fallback path — provider-prompt secrecy on due cards is
// already proven by TestQuestionAssistBlocksAllSolutionFieldsAcrossAllFiveLevelsOnDueReviewCard.
type journeyAIRepo struct{ aiapp.Repository }

func (journeyAIRepo) CountQuestionAssistSince(context.Context, string, time.Time) (int, error) {
	return 0, nil
}
func (journeyAIRepo) InsertInteraction(context.Context, ai.Interaction) error { return nil }

type journeyContentReader struct{}

func (journeyContentReader) SearchPublicCourses(context.Context, string, int) ([]content.PublicSearchPreview, error) {
	return nil, nil
}
func (journeyContentReader) SearchPublicLessons(context.Context, string, int) ([]content.PublicSearchPreview, error) {
	return nil, nil
}

// journeyQuestionReader mirrors the SQL preview contract: title is the stem
// prefix only; the preview type cannot carry solution fields.
type journeyQuestionReader struct{}

func (journeyQuestionReader) SearchPublicQuestions(context.Context, string, int) ([]question.PublicSearchPreview, error) {
	return []question.PublicSearchPreview{{
		ID: "q-journey", Title: journeyStem, Subtitle: "medium",
		PathID: "path-1", SubjectID: "subject-1",
	}}, nil
}
