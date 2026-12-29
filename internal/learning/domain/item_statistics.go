package domain

import (
	"errors"
	"math"
	"time"
)

// CTT is a descriptive, offline fixed-form shadow baseline. It is not a
// calibrated ability/readiness/official-grade model and is not a public API.
var ErrInvalidCTT = errors.New("invalid fixed-form CTT shadow input")
var ErrCTTCohortLimit = errors.New("CTT cohort exceeds bounded shadow limit")

const (
	CTTMaxItems    = 500
	CTTMaxLearners = 500
)

type CTTScope struct {
	AssessmentID                string
	AssessmentVersion           int
	PathID, SubjectID           string
	From, Until                 time.Time // submitted time, [From, Until)
	DataRevision, PolicyVersion string
	MinComplete                 int // computation gate, NOT a privacy or calibration threshold
}

func (s CTTScope) Validate() error {
	if s.AssessmentID == "" || s.AssessmentVersion < 1 || s.PathID == "" || s.SubjectID == "" ||
		s.DataRevision == "" || s.PolicyVersion == "" || s.From.IsZero() || !s.Until.After(s.From) ||
		s.Until.Sub(s.From) > 366*24*time.Hour || s.MinComplete < 3 || s.MinComplete > CTTMaxLearners {
		return ErrInvalidCTT
	}
	return nil
}

// CTTFormItem is the exact immutable question version, never the mutable
// current question record. CorrectOption is for input validation only.
type CTTFormItem struct {
	QuestionID      string
	QuestionVersion int
	OptionIndices   []int
	CorrectOption   int
}

// A nil SelectedOption and nil ScoredCorrect denote unanswered (not wrong).
// Both populated denote a persisted and scored answer. Partial/corrupt rows
// exclude the entire learner from this descriptive cohort.
type CTTAnswer struct {
	SelectedOption *int
	ScoredCorrect  *bool
}

type CTTItemStatistics struct {
	QuestionID                                         string
	QuestionVersion                                    int
	Administered, Answered, Correct, Wrong, Unanswered int
	CorrectPerAnswered                                 *float64
	CorrectPerAdministered                             *float64
	OptionCounts                                       map[int]int
	CompleteCases                                      int
	CompleteCorrect, CompleteWrong                     int            `json:"-"`
	CompleteRestCells                                  map[int][2]int `json:"-"`
	CorrectedItemRestCorrelation                       *float64
}

type CTTReport struct {
	Scope CTTScope
	// Candidate attempts are only first directly submitted attempts in scope.
	// Excluded attempts are absent from every denominator, not treated as wrong.
	CandidateAttempts, IncludedLearners, InvalidAttempts, ExcludedAttempts int
	Items                                                                  []CTTItemStatistics
}

// Online covariance (Welford) avoids cancellation and does not store pairs.
type cttCovariance struct {
	n                         int
	meanX, meanY, m2X, m2Y, c float64
}

func (v *cttCovariance) add(x, y float64) {
	v.n++
	dx, dy := x-v.meanX, y-v.meanY
	v.meanX += dx / float64(v.n)
	v.meanY += dy / float64(v.n)
	v.m2X += dx * (x - v.meanX)
	v.m2Y += dy * (y - v.meanY)
	v.c += dx * (y - v.meanY)
}
func (v cttCovariance) correlation(min int) *float64 {
	if v.n < min || v.m2X <= 0 || v.m2Y <= 0 {
		return nil
	}
	r := v.c / math.Sqrt(v.m2X*v.m2Y)
	if math.IsNaN(r) || math.IsInf(r, 0) {
		return nil
	}
	r = math.Max(-1, math.Min(1, r))
	return &r
}
func cttRatio(n, d int) *float64 {
	if d == 0 {
		return nil
	}
	value := float64(n) / float64(d)
	return &value
}

// ComputeCTT requires one anonymized answer vector per independently selected
// learner, aligned to the same fixed form. It deliberately separates missing
// answers from wrong answers and uses complete cases only for item-rest.
func ComputeCTT(scope CTTScope, form []CTTFormItem, learners [][]CTTAnswer, excludedAttempts int) (CTTReport, error) {
	if err := scope.Validate(); err != nil {
		return CTTReport{}, err
	}
	if len(form) == 0 || len(form) > CTTMaxItems || excludedAttempts < 0 {
		return CTTReport{}, ErrInvalidCTT
	}
	if excludedAttempts > CTTMaxLearners || len(learners) > CTTMaxLearners-excludedAttempts {
		return CTTReport{}, ErrCTTCohortLimit
	}
	out := CTTReport{Scope: scope, CandidateAttempts: len(learners) + excludedAttempts, ExcludedAttempts: excludedAttempts, Items: make([]CTTItemStatistics, len(form))}
	seen := map[string]bool{}
	moments := make([]cttCovariance, len(form))
	for i, item := range form {
		if item.QuestionID == "" || item.QuestionVersion < 1 || seen[item.QuestionID] || len(item.OptionIndices) < 2 || len(item.OptionIndices) > 20 {
			return CTTReport{}, ErrInvalidCTT
		}
		seen[item.QuestionID] = true
		options := make(map[int]int, len(item.OptionIndices))
		for _, option := range item.OptionIndices {
			if _, exists := options[option]; exists || option < 0 {
				return CTTReport{}, ErrInvalidCTT
			}
			options[option] = 0
		}
		if _, exists := options[item.CorrectOption]; !exists {
			return CTTReport{}, ErrInvalidCTT
		}
		out.Items[i] = CTTItemStatistics{QuestionID: item.QuestionID, QuestionVersion: item.QuestionVersion, OptionCounts: options, CompleteRestCells: make(map[int][2]int)}
	}
	for _, row := range learners {
		if len(row) != len(form) {
			out.InvalidAttempts++
			continue
		}
		valid, complete, total := true, true, 0
		for i, answer := range row {
			if answer.SelectedOption == nil && answer.ScoredCorrect == nil {
				complete = false
				continue
			}
			if answer.SelectedOption == nil || answer.ScoredCorrect == nil {
				valid = false
				break
			}
			if _, exists := out.Items[i].OptionCounts[*answer.SelectedOption]; !exists || *answer.ScoredCorrect != (*answer.SelectedOption == form[i].CorrectOption) {
				valid = false
				break
			}
			if *answer.ScoredCorrect {
				total++
			}
		}
		if !valid {
			out.InvalidAttempts++
			continue
		}
		out.IncludedLearners++
		for i, answer := range row {
			item := &out.Items[i]
			item.Administered++
			if answer.SelectedOption == nil {
				item.Unanswered++
				continue
			}
			item.Answered++
			item.OptionCounts[*answer.SelectedOption]++
			x := 0
			if *answer.ScoredCorrect {
				item.Correct++
				x = 1
			} else {
				item.Wrong++
			}
			if complete {
				if x == 1 {
					item.CompleteCorrect++
				} else {
					item.CompleteWrong++
				}
				cells := item.CompleteRestCells[total-x]
				cells[x]++
				item.CompleteRestCells[total-x] = cells
				moments[i].add(float64(x), float64(total-x))
			}
		}
	}
	for i := range out.Items {
		item := &out.Items[i]
		item.CorrectPerAnswered = cttRatio(item.Correct, item.Answered)
		item.CorrectPerAdministered = cttRatio(item.Correct, item.Administered)
		item.CompleteCases = moments[i].n
		item.CorrectedItemRestCorrelation = moments[i].correlation(scope.MinComplete)
	}
	return out, nil
}
