package domain

import "testing"

func TestLearnerStemRemovesOnlyDelimitedBankCode(t *testing.T) {
	for _, tc := range []struct{ stem, code, want string }{
		{"PHYS26-L01-Q03 · احسب السرعة", "PHYS26-L01-Q03", "احسب السرعة"},
		{"PHYS26-L01-Q03: احسب السرعة", "PHYS26-L01-Q03", "احسب السرعة"},
		{"PHYS26-L01-Q030 · احسب السرعة", "PHYS26-L01-Q03", "PHYS26-L01-Q030 · احسب السرعة"},
		{"12: احسب السرعة", "12", "12: احسب السرعة"},
		{"ما معنى الرمز PHYS26-L01-Q03؟", "PHYS26-L01-Q03", "ما معنى الرمز PHYS26-L01-Q03؟"},
		{"PHYS26-L01-Q03 · ", "PHYS26-L01-Q03", ""},
		{"صِف الشكل 1", "", "صِف الشكل 1"},
	} {
		if got := LearnerStem(tc.stem, tc.code); got != tc.want {
			t.Errorf("LearnerStem(%q,%q)=%q; want %q", tc.stem, tc.code, got, tc.want)
		}
	}
}
