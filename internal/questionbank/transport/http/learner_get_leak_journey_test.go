package questionhttp

import (
	"encoding/json"
	"strings"
	"testing"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// Learner GET of a published question is a pre-attempt payload. The HTTP
// presenter is the typed learner allowlist (see GetPublished), so it must
// withhold every solution field of the authored row by itself — not rely on
// the repository blanking values — while keeping stem, passage and options.
func TestPresentLearnerWithholdsAllSolutionFieldsBeforeAttempt(t *testing.T) {
	correct := 1
	row := question.Question{
		ID: "q-journey", QuestionCode: "Q-JOURNEY", CurrentVersion: 3,
		PathID: "path-1", PathCode: "QDR", SubjectID: "subject-1",
		Version: question.QuestionVersion{
			Version: 3, QuestionType: question.QuestionMCQ,
			TextContent:        "JOURNEY_STEM ما ناتج العملية؟",
			CorrectOptionIndex: &correct,
			Explanation:        "JOURNEY_SECRET_EXPLANATION",
			Hint:               "JOURNEY_SECRET_HINT",
			SolvingStrategy:    "JOURNEY_SECRET_STRATEGY",
			VideoURL:           "https://videos.example/JOURNEY_SECRET_VIDEO",
			SourceMeta:         json.RawMessage(`{"passage":"JOURNEY_PASSAGE قطعة الاستيعاب","staffNote":"JOURNEY_SECRET_SOURCE_META"}`),
			AIContext:          json.RawMessage(`{"optionTexts":["خيار أول","خيار ثانٍ"],"readableText":"JOURNEY_SECRET_AI_CONTEXT"}`),
			VoiceExplanation:   json.RawMessage(`{"url":"https://videos.example/JOURNEY_SECRET_VOICE"}`),
		},
		Options: []question.Option{{Index: 0, Text: "خيار أول"}, {Index: 1, Text: "خيار ثانٍ"}},
	}
	raw, err := json.Marshal(presentLearner(row))
	if err != nil {
		t.Fatal(err)
	}
	payload := string(raw)
	for _, secret := range []string{
		"JOURNEY_SECRET_EXPLANATION", "JOURNEY_SECRET_HINT", "JOURNEY_SECRET_STRATEGY",
		"JOURNEY_SECRET_VIDEO", "JOURNEY_SECRET_SOURCE_META", "JOURNEY_SECRET_AI_CONTEXT",
		"JOURNEY_SECRET_VOICE", "correctOptionIndex", "explanation", "hint", "solvingStrategy",
		"videoUrl", "aiContext", "sourceMeta", "voiceExplanation",
	} {
		if strings.Contains(payload, secret) {
			t.Errorf("learner GET payload leaked %q before attempt: %s", secret, payload)
		}
	}
	for _, want := range []string{"JOURNEY_STEM", "JOURNEY_PASSAGE", "خيار أول", "خيار ثانٍ"} {
		if !strings.Contains(payload, want) {
			t.Errorf("learner GET payload lost stem material %q: %s", want, payload)
		}
	}
}
