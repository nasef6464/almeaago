package domain

import (
	"errors"
	"math"
	"testing"
	"time"
)

func cttScope() CTTScope {
	now := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	return CTTScope{AssessmentID: "a", AssessmentVersion: 1, PathID: "p", SubjectID: "s", From: now, Until: now.AddDate(0, 0, 30), DataRevision: "fixture", PolicyVersion: "shadow-1", MinComplete: 3}
}
func cttAnswer(selected int, correct bool) CTTAnswer { return CTTAnswer{&selected, &correct} }
func TestCTTFixedFormStatistics(t *testing.T) {
	form := []CTTFormItem{{"q1", 1, []int{0, 1}, 1}, {"q2", 3, []int{0, 1}, 1}, {"q3", 2, []int{0, 1}, 1}}
	y, n := cttAnswer(1, true), cttAnswer(0, false)
	rows := [][]CTTAnswer{{y, y, n}, {y, y, n}, {n, n, y}, {n, n, y}, {y, {}, n}, {cttAnswer(0, true), y, y}}
	report, err := ComputeCTT(cttScope(), form, rows, 1)
	if err != nil {
		t.Fatal(err)
	}
	if report.CandidateAttempts != 7 || report.IncludedLearners != 5 || report.InvalidAttempts != 1 || report.ExcludedAttempts != 1 {
		t.Fatalf("cohort counts: %+v", report)
	}
	one, two, three := report.Items[0], report.Items[1], report.Items[2]
	if one.Administered != 5 || one.Answered != 5 || one.Correct != 3 || one.Wrong != 2 || one.OptionCounts[1] != 3 || one.CompleteCases != 4 {
		t.Fatalf("item one counts: %+v", one)
	}
	if two.Answered != 4 || two.Unanswered != 1 || two.Correct != 2 || *two.CorrectPerAnswered != .5 || *two.CorrectPerAdministered != .4 {
		t.Fatalf("missing answer treated incorrectly: %+v", two)
	}
	// Item 1 rest is constant; including the item itself would spuriously inflate correlation.
	if one.CorrectedItemRestCorrelation != nil {
		t.Fatalf("constant rest must be null: %+v", one)
	}
	if three.CorrectedItemRestCorrelation == nil || math.Abs(*three.CorrectedItemRestCorrelation+1) > 1e-12 {
		t.Fatalf("reverse discrimination: %+v", three)
	}
}
func TestCTTEmptyAndInsufficientEvidence(t *testing.T) {
	form := []CTTFormItem{{"q", 1, []int{0, 1}, 1}}
	report, err := ComputeCTT(cttScope(), form, [][]CTTAnswer{{{}}, {{}}}, 0)
	if err != nil {
		t.Fatal(err)
	}
	item := report.Items[0]
	if item.CorrectPerAnswered != nil || item.CorrectedItemRestCorrelation != nil || item.CorrectPerAdministered == nil || *item.CorrectPerAdministered != 0 || item.Unanswered != 2 {
		t.Fatalf("unanswered: %+v", item)
	}
	report, err = ComputeCTT(cttScope(), form, nil, 0)
	if err != nil || report.Items[0].CorrectPerAdministered != nil {
		t.Fatalf("empty falsely measured: %+v %v", report, err)
	}
	if _, err = ComputeCTT(cttScope(), form, nil, CTTMaxLearners+1); !errors.Is(err, ErrCTTCohortLimit) {
		t.Fatalf("cap: %v", err)
	}
	if _, err = ComputeCTT(cttScope(), append(form, form[0]), nil, 0); !errors.Is(err, ErrInvalidCTT) {
		t.Fatalf("duplicate: %v", err)
	}
}
func TestCTTPositiveAndSmallSample(t *testing.T) {
	form := []CTTFormItem{{"q1", 1, []int{0, 1}, 1}, {"q2", 1, []int{0, 1}, 1}}
	y, n := cttAnswer(1, true), cttAnswer(0, false)
	rows := [][]CTTAnswer{{y, y}, {n, n}, {y, y}, {n, n}}
	report, err := ComputeCTT(cttScope(), form, rows, 0)
	if err != nil || report.Items[0].CorrectedItemRestCorrelation == nil || *report.Items[0].CorrectedItemRestCorrelation != 1 {
		t.Fatalf("positive: %+v %v", report, err)
	}
	report, err = ComputeCTT(cttScope(), form, rows[:2], 0)
	if err != nil || report.Items[0].CorrectedItemRestCorrelation != nil {
		t.Fatalf("small sample: %+v %v", report, err)
	}
}
