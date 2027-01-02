package studentquestion

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestRevealWithholdsSecretsUntilCompleted(t *testing.T) {
	key := 2
	pending := Reveal(false, false, &key, "because")
	body, _ := json.Marshal(pending)
	for _, secret := range []string{"correctOptionIndex", "explanation", "because"} {
		if strings.Contains(string(body), secret) {
			t.Fatalf("leaked %s before completion: %s", secret, body)
		}
	}
	done := Reveal(false, true, &key, "because")
	if done.CorrectOptionIndex == nil || *done.CorrectOptionIndex != 2 || done.Explanation != "because" {
		t.Fatalf("completed result must reveal key and explanation: %+v", done)
	}
}
