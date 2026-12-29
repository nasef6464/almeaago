package domain

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
)

const (
	CTTDiagnosticPolicy       = "ctt-monthly-shadow-v1"
	CTTReleaseMinimum         = 10
	CTTReleaseMinimumComplete = 40
)

// CTTDiagnostic contains only privacy-released descriptive aggregates.
// Candidate, invalid, excluded and raw evidence fingerprints are not public:
// those complements and raw hashes could bypass suppression.
type CTTDiagnostic struct {
	AssessmentID      string              `json:"assessmentId"`
	AssessmentVersion int                 `json:"assessmentVersion"`
	PathID            string              `json:"pathId"`
	SubjectID         string              `json:"subjectId"`
	Month             string              `json:"month"`
	PolicyVersion     string              `json:"policyVersion"`
	DataRevision      string              `json:"dataRevision,omitempty"`
	Status            string              `json:"status"`
	IncludedLearners  *int                `json:"includedLearners"`
	MinimumCohort     int                 `json:"minimumCohort"`
	MinimumComplete   int                 `json:"minimumComplete"`
	Calibrated        bool                `json:"calibrated"`
	Items             []CTTDiagnosticItem `json:"items"`
}
type CTTDiagnosticItem struct {
	QuestionID                   string      `json:"questionId"`
	QuestionVersion              int         `json:"questionVersion"`
	Status                       string      `json:"status"`
	Administered                 *int        `json:"administered"`
	Answered                     *int        `json:"answered"`
	Correct                      *int        `json:"correct"`
	Wrong                        *int        `json:"wrong"`
	Unanswered                   *int        `json:"unanswered"`
	CorrectPerAnswered           *float64    `json:"correctPerAnswered"`
	CorrectPerAdministered       *float64    `json:"correctPerAdministered"`
	OptionCounts                 map[int]int `json:"optionCounts"`
	CompleteCases                *int        `json:"completeCases"`
	CorrectedItemRestCorrelation *float64    `json:"correctedItemRestCorrelation"`
}

func cttReleaseInt(n int) *int { return &n }
func cttCountsReleasable(item CTTItemStatistics) bool {
	return item.Correct >= CTTReleaseMinimum && item.Wrong >= CTTReleaseMinimum && cttZeroOrLarge(item.Unanswered)
}

func cttRestReleasable(item CTTItemStatistics) bool {
	if len(item.CompleteRestCells) == 0 {
		return false
	}
	total := 0
	for _, cell := range item.CompleteRestCells {
		if cell[0] < CTTReleaseMinimum || cell[1] < CTTReleaseMinimum {
			return false
		}
		total += cell[0] + cell[1]
	}
	return total == item.CompleteCases
}

func cttZeroOrLarge(n int) bool { return n == 0 || n >= CTTReleaseMinimum }

// ReleaseCTTDiagnostic is an all-or-nothing per-item count block, preventing
// reconstruction of a small correctness/missingness cell from totals.
// Option counts are released together or not at all. Correlation additionally
// requires complete-case outcome support; no public readiness model implied.
func ReleaseCTTDiagnostic(raw CTTReport) (CTTDiagnostic, error) {
	if raw.Scope.PolicyVersion != CTTDiagnosticPolicy || raw.Scope.MinComplete != CTTReleaseMinimumComplete || raw.Scope.DataRevision == "" || raw.IncludedLearners < 0 || raw.IncludedLearners > CTTMaxLearners || len(raw.Items) == 0 || len(raw.Items) > CTTMaxItems {
		return CTTDiagnostic{}, ErrInvalidCTT
	}
	out := CTTDiagnostic{
		AssessmentID: raw.Scope.AssessmentID, AssessmentVersion: raw.Scope.AssessmentVersion, PathID: raw.Scope.PathID, SubjectID: raw.Scope.SubjectID,
		Month: raw.Scope.From.UTC().Format("2006-01"), PolicyVersion: CTTDiagnosticPolicy, Status: "insufficient_cohort", MinimumCohort: CTTReleaseMinimum, MinimumComplete: CTTReleaseMinimumComplete,
		Items: []CTTDiagnosticItem{},
	}
	if raw.IncludedLearners < CTTReleaseMinimum {
		return out, nil
	}
	out.IncludedLearners = cttReleaseInt(raw.IncludedLearners)
	out.Status = "suppressed_items"
	allItemCountsSafe := true
	for _, item := range raw.Items {
		if !cttCountsReleasable(item) {
			allItemCountsSafe = false
		}
	}
	for _, item := range raw.Items {
		row := CTTDiagnosticItem{QuestionID: item.QuestionID, QuestionVersion: item.QuestionVersion, Status: "suppressed"}
		if item.Administered != raw.IncludedLearners || item.Correct < 0 || item.Wrong < 0 || item.Unanswered < 0 || item.Answered < 0 || item.Correct+item.Wrong != item.Answered || item.Answered+item.Unanswered != item.Administered || item.CompleteCases < 0 || item.CompleteCases > item.Administered || item.CompleteCorrect+item.CompleteWrong != item.CompleteCases {
			return CTTDiagnostic{}, ErrInvalidCTT
		}
		// Both outcomes must have support. Homogeneous all-correct/all-wrong
		// cohorts are not exposed, despite a zero cell.
		if cttCountsReleasable(item) {
			row.Status = "available"
			out.Status = "available"
			row.Administered = cttReleaseInt(item.Administered)
			row.Answered = cttReleaseInt(item.Answered)
			row.Correct = cttReleaseInt(item.Correct)
			row.Wrong = cttReleaseInt(item.Wrong)
			row.Unanswered = cttReleaseInt(item.Unanswered)
			row.CorrectPerAnswered = item.CorrectPerAnswered
			row.CorrectPerAdministered = item.CorrectPerAdministered
			total, safe := 0, true
			for _, n := range item.OptionCounts {
				total += n
				if !cttZeroOrLarge(n) {
					safe = false
				}
			}
			if safe && total == item.Answered {
				row.OptionCounts = map[int]int{}
				for key, n := range item.OptionCounts {
					row.OptionCounts[key] = n
				}
			}
			if allItemCountsSafe && cttRestReleasable(item) && item.CompleteCases >= CTTReleaseMinimumComplete && item.CompleteCorrect >= CTTReleaseMinimum && item.CompleteWrong >= CTTReleaseMinimum && cttZeroOrLarge(raw.IncludedLearners-item.CompleteCases) && item.CorrectedItemRestCorrelation != nil {
				row.CompleteCases = cttReleaseInt(item.CompleteCases)
				row.CorrectedItemRestCorrelation = item.CorrectedItemRestCorrelation
			}
		}
		out.Items = append(out.Items, row)
	}
	if out.Status == "available" {
		// Hash only the released aggregate snapshot. Changing suppressed data
		// must not create a new externally visible fingerprint. This revision
		// is derived from real calculated statistics, not the request alone.
		body, err := json.Marshal(out)
		if err != nil {
			return CTTDiagnostic{}, err
		}
		sum := sha256.Sum256(body)
		out.DataRevision = hex.EncodeToString(sum[:])
	}
	return out, nil
}
