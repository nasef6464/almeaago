package postgres

import "testing"

func TestResultSkillBand(t *testing.T) {
	for _, tc := range []struct {
		correct, total, mastery int
		status                  string
	}{
		{49, 100, 49, "weak"}, {50, 100, 50, "average"}, {59, 100, 59, "average"},
		{60, 100, 60, "average"}, {79, 100, 79, "average"}, {80, 100, 80, "strong"},
		{1, 3, 33, "weak"}, {2, 3, 67, "average"},
	} {
		mastery, status := resultSkillBand(tc.correct, tc.total)
		if mastery != tc.mastery || status != tc.status {
			t.Errorf("%d/%d: got %d %s", tc.correct, tc.total, mastery, status)
		}
	}
}

func TestResultSkillEvidence(t *testing.T) {
	for _, tc := range []struct {
		correct, answered, total, raw, accuracy int
		status                                  string
	}{
		{0, 0, 10, 0, -1, "insufficient"}, {0, 1, 10, 0, 0, "insufficient"}, {1, 1, 10, 10, 100, "insufficient"}, {2, 2, 10, 20, 100, "insufficient"},
		{3, 3, 10, 30, 100, "strong"}, {1, 3, 10, 10, 33, "weak"}, {2, 3, 10, 20, 67, "average"},
	} {
		raw, accuracy, status := resultSkillEvidence(tc.correct, tc.answered, tc.total)
		gotAccuracy := -1
		if accuracy != nil {
			gotAccuracy = *accuracy
		}
		if raw != tc.raw || gotAccuracy != tc.accuracy || status != tc.status {
			t.Fatalf("%+v: got %d,%d,%s", tc, raw, gotAccuracy, status)
		}
	}
}
