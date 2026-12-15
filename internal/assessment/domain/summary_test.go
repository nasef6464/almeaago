package domain

import (
	"encoding/json"
	"strings"
	"testing"
)

// The assessment list card must show the same question count, time limit and
// targeted classes as the preview, so Summary carries them in its JSON.
func TestSummaryCarriesCardFields(t *testing.T) {
	limit := 2700
	summary := Summary{
		ID:               "a1",
		QuestionCount:    12,
		TimeLimitSeconds: &limit,
		TargetClassNames: []string{"أول ثانوي أ"},
	}
	raw, err := json.Marshal(summary)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"questionCount":12`, `"timeLimitSeconds":2700`, `"targetClassNames":["أول ثانوي أ"]`} {
		if !strings.Contains(string(raw), want) {
			t.Fatalf("summary JSON %s missing %s", raw, want)
		}
	}

	empty := Summary{ID: "a2"}
	raw, err = json.Marshal(empty)
	if err != nil {
		t.Fatal(err)
	}
	// Zero questions is a real value and must not disappear; an untargeted
	// test must serialize as an empty list, never null-as-all-classes.
	if !strings.Contains(string(raw), `"questionCount":0`) {
		t.Fatalf("summary JSON %s must carry explicit zero questionCount", raw)
	}
	if !strings.Contains(string(raw), `"targetClassNames":[]`) {
		t.Fatalf("summary JSON %s must carry empty targetClassNames list", raw)
	}
}
