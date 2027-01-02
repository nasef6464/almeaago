package domain

import (
	"encoding/json"
	"fmt"
	"os"
	"testing"
	"time"
)

// Band thresholds come from pinned Legacy TypeScript; the mastered label
// additionally requires the MEAS evidence/distinct/recency gate, so cases
// are evaluated with sufficient fresh distinct evidence.
func TestLegacySkillPolicyGolden(t *testing.T) {
	data, err := os.ReadFile("testdata/legacy_learning_golden.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Cases []struct {
			Mastery        float64
			Attempts       int
			Status, Action string
		}
	}
	if err = json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	if len(fixture.Cases) == 0 {
		t.Fatal("source oracle has no cases")
	}
	for _, c := range fixture.Cases {
		t.Run(fmt.Sprintf("mastery=%g/attempts=%d", c.Mastery, c.Attempts), func(t *testing.T) {
			now := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)
			if got := SkillStatusFor(c.Mastery, MinMasteredEvidence, MinMasteredDistinctQuestions, now, now); got != c.Status {
				t.Errorf("status got %q want Legacy %q", got, c.Status)
			}
			if got := RecommendedAction(c.Mastery, c.Attempts); got != c.Action {
				t.Errorf("action got %q want Legacy %q", got, c.Action)
			}
		})
	}
}
