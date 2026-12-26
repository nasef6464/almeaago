package application

import (
	"encoding/json"
	"testing"
)

func TestInteractiveVideoValidation(t *testing.T) {
	valid := `{"interactiveQuestions":[{"id":"bank-1","timestamp":20,"rewatchTimestamp":5,"mustPass":true,"actionOnFail":"rewatch","inlineQuestion":{"text":"Question","options":["A","B"],"correctOptionIndex":0}}]}`
	cases := []struct {
		name, body, source, link string
		duration                 int
		wantValid                bool
	}{
		{"plain noninteractive Vimeo", "description", "vimeo", "https://vimeo.com/123", 30, true},
		{"empty noninteractive Drive", `{"interactiveQuestions":[]}`, "", "https://drive.google.com/open?id=lesson", 0, true},
		{"valid YouTube", valid, "youtube", "https://youtu.be/abcDE1234_-", 40, true},
		{"valid direct", valid, "", "https://cdn.example.test/video.mp4?a=1", 40, true},
		{"valid upload draft", valid, "upload", "", 40, true},
		{"unknown duration", valid, "upload", "", 0, true},
		{"mislabelled Vimeo", valid, "youtube", "https://vimeo.com/123", 40, false},
		{"Drive iframe", valid, "", "https://drive.google.com/open?id=lesson", 40, false},
		{"at video end", valid, "upload", "", 20, false},
		{"after video end", valid, "upload", "", 19, false},
		{"malformed array", `{"interactiveQuestions":{}}`, "upload", "", 40, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := validateInteractiveVideo(tc.body, tc.source, tc.link, tc.duration) == nil; got != tc.wantValid {
				t.Fatalf("valid = %v, want %v", got, tc.wantValid)
			}
		})
	}
	var doc map[string]any
	if err := json.Unmarshal([]byte(valid), &doc); err != nil {
		t.Fatal(err)
	}
	q := doc["interactiveQuestions"].([]any)[0].(map[string]any)
	for _, tc := range []struct {
		name, key string
		value     any
	}{
		{"blank ID", "id", ""},
		{"fractional timestamp", "timestamp", 20.5},
		{"rewatch after checkpoint", "rewatchTimestamp", 21},
		{"invalid action", "actionOnFail", "skip"},
		{"missing required flag", "mustPass", nil},
		{"missing correct choice", "inlineQuestion", map[string]any{"text": "Question", "options": []string{"A", "B"}}},
		{"out-of-range choice", "inlineQuestion", map[string]any{"text": "Question", "options": []string{"A", "B"}, "correctOptionIndex": 2}},
		{"blank ordinary choice", "inlineQuestion", map[string]any{"text": "Question", "options": []string{"A", ""}, "correctOptionIndex": 0}},
		{"null image option", "inlineQuestion", map[string]any{"imageUrl": "https://example.test/question.png", "options": []any{"", nil}, "correctOptionIndex": 0}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			old := q[tc.key]
			q[tc.key] = tc.value
			raw, err := json.Marshal(doc)
			q[tc.key] = old
			if err != nil {
				t.Fatal(err)
			}
			if validateInteractiveVideo(string(raw), "upload", "", 40) == nil {
				t.Fatal("invalid checkpoint accepted")
			}
		})
	}
	doc["interactiveQuestions"] = []any{q, q}
	raw, err := json.Marshal(doc)
	if err != nil {
		t.Fatal(err)
	}
	if validateInteractiveVideo(string(raw), "upload", "", 40) == nil {
		t.Fatal("duplicate checkpoint accepted")
	}
}

func TestInteractiveVideoMetadataOnlyDoesNotRevalidateLegacy(t *testing.T) {
	old := `{"text":"old","interactiveQuestions":[{"id":"legacy"}]}`
	edit := `{"interactiveQuestions":[{"id":"legacy"}],"text":"new"}`
	if interactiveVideoQuestionsChanged(old, edit) {
		t.Fatal("description-only change incorrectly revalidates legacy checkpoint")
	}
	if !interactiveVideoQuestionsChanged(old, `{"interactiveQuestions":[{"id":"different"}]}`) {
		t.Fatal("checkpoint edit not detected")
	}
	if interactiveVideoQuestionsChanged("plain description", `{"text":"new","interactiveQuestions":[]}`) {
		t.Fatal("empty list changed")
	}
}
