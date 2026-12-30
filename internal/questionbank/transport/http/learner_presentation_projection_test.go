package questionhttp

import (
	"encoding/json"
	"strings"
	"testing"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestPresentSummariesExposesLearnerPresentationMathDirectionWithoutPrivateContext(t *testing.T) {
	got := presentSummaries([]question.QuestionSummary{{
		ID: "q1", QuestionCode: "Q-1",
		LearnerPresentation: &question.LearnerPresentation{MathDirection: "rtl"},
	}})
	if len(got) != 1 {
		t.Fatalf("got %d summaries", len(got))
	}
	presentation, ok := got[0]["learnerPresentation"].(*question.LearnerPresentation)
	if !ok || presentation == nil || presentation.MathDirection != "rtl" {
		t.Fatalf("learnerPresentation missing from list response: %#v", got[0]["learnerPresentation"])
	}
	raw, err := json.Marshal(got[0])
	if err != nil {
		t.Fatal(err)
	}
	for _, forbidden := range []string{"aiContext", "sourceMeta", "visualDescription"} {
		if strings.Contains(string(raw), forbidden) {
			t.Fatalf("staff list response leaked %q: %s", forbidden, raw)
		}
	}
}

func TestPresentStaffExposesPublicLearnerPresentationFromSourceMeta(t *testing.T) {
	row := question.Question{
		ID: "q1", QuestionCode: "Q-1", CurrentVersion: 1,
		Version: question.QuestionVersion{
			Version: 1, TextContent: "نص", QuestionType: question.QuestionMCQ,
			SourceMeta: json.RawMessage(`{"passage":"قطعة","learnerPresentation":{"mathDirection":"rtl","optionLabelStyle":"latin"}}`),
		},
	}
	got := presentStaff(row)
	presentation, ok := got["learnerPresentation"].(*question.LearnerPresentation)
	if !ok || presentation == nil || presentation.MathDirection != "rtl" || presentation.OptionLabelStyle != "latin" {
		t.Fatalf("staff detail learnerPresentation missing: %#v", got["learnerPresentation"])
	}
}

func TestPresentLearnerProjectsPinnedReadingPassageAndPathOnly(t *testing.T) {
	row := question.Question{ID: "q1", PathCode: "TAH-MATH", CurrentVersion: 7, Version: question.QuestionVersion{
		Version: 7, TextContent: "نص", SourceMeta: json.RawMessage(`{"passage":"قطعة معادلة","secret":"STAFF-ONLY","learnerPresentation":{"mathDirection":"ltr"}}`),
		Explanation: "PRIVATE-EXPLANATION",
	}}
	got := presentLearner(row)
	if got["pathCode"] != "TAH-MATH" || got["passage"] != "قطعة معادلة" || got["version"] != 7 {
		t.Fatalf("incorrect public checkpoint projection: %#v", got)
	}
	data, err := json.Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	for _, forbidden := range []string{"STAFF-ONLY", "PRIVATE-EXPLANATION", "sourceMeta", "correctOptionIndex"} {
		if strings.Contains(string(data), forbidden) {
			t.Fatalf("leaked %q", forbidden)
		}
	}
}
