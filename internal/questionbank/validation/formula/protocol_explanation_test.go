package formula

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestExplanationFieldMatchesQuestionBank30KBAllowance(t *testing.T) {
	digest, err := Digest()
	if err != nil {
		t.Fatal(err)
	}
	makeRaw := func(explanation string) []byte {
		raw, marshalErr := json.Marshal(Request{
			Protocol:     Protocol,
			SourceDigest: digest,
			Revision:     1,
			Question: Question{
				PathCode:    "TAH",
				Text:        "ordinary",
				Explanation: explanation,
				Options:     []string{},
			},
		})
		if marshalErr != nil {
			t.Fatal(marshalErr)
		}
		return raw
	}
	// 25 KB Arabic explanation must be accepted (matches version_input.go 30KB limit).
	validArabic := strings.Repeat("ش", 12500) // 25,000 UTF-8 bytes
	if _, err := DecodeWorkerRequest(makeRaw(validArabic)); err != nil {
		t.Fatalf("expected 25KB explanation to pass protocol validation, got %v", err)
	}
	// Over 30 KB must still be rejected.
	if _, err := DecodeWorkerRequest(makeRaw(strings.Repeat("a", maxExplanationField+1))); err == nil {
		t.Fatal("expected explanation exceeding 30KB to be rejected")
	}
}
