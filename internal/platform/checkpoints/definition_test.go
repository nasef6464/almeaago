package checkpoints

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestDefinitionPrivacyAndFingerprint(t *testing.T) {
	raw := `{"text":"intro","interactiveQuestions":[{"id":"q","timestamp":10,"mustPass":true,"actionOnFail":"continue","inlineQuestion":{"text":"Q","pathCode":"TAH-MATH","options":["A","B"],"correctOptionIndex":1,"explanation":"key","learnerPresentation":{"mathDirection":"rtl","answer":"B"}}}]}`
	rows, err := Parse(raw)
	if err != nil || len(rows) != 1 || !rows[0].Required || !rows[0].Correct(1) || rows[0].Correct(0) {
		t.Fatalf("invalid definition: %v %v", rows, err)
	}
	safe := PublicContent(raw)
	for _, secret := range []string{"correctOptionIndex", "explanation", "answer", "fingerprint"} {
		if strings.Contains(safe, secret) {
			t.Fatalf("leaked %s: %s", secret, safe)
		}
	}
	if !json.Valid([]byte(safe)) || !strings.Contains(safe, "mathDirection") || !strings.Contains(safe, "TAH-MATH") {
		t.Fatal(safe)
	}
	edited, _ := Parse(strings.Replace(raw, "intro", "new", 1))
	if edited[0].Fingerprint != rows[0].Fingerprint {
		t.Fatal("unrelated metadata invalidated pass")
	}
	changed, _ := Parse(strings.Replace(raw, `"correctOptionIndex":1`, `"correctOptionIndex":0`, 1))
	if changed[0].Fingerprint == rows[0].Fingerprint {
		t.Fatal("answer edit failed to invalidate pass")
	}
	if _, err := Parse(strings.Replace(raw, `"correctOptionIndex":1`, `"correctOptionIndex":9`, 1)); err == nil {
		t.Fatal("invalid mandatory definition accepted")
	}
}
