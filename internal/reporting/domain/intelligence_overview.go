package domain

import "time"

// IntelligenceQuery selects one subject and a bounded recent window; no
// per-student, school or class filter permits reconstructing hidden cohorts.
type IntelligenceQuery struct {
	PathID, SubjectID      string
	Days                   int
	AsOf                   time.Time
	SuppressLearnerMetrics bool
}

const IntelligenceMinimumCohort = 10
const IntelligenceAwaitingPrivacyPolicy = "awaiting_privacy_policy"
const IntelligenceSyntheticPreview = "synthetic_preview"

type IntelligenceSourceSummary struct {
	Source            string   `json:"source"`
	Suppressed        bool     `json:"suppressed"`
	MeasuredStudents  *int     `json:"measuredStudents"`
	DistinctResponses *int     `json:"distinctResponses"`
	CorrectResponses  *int     `json:"correctResponses"`
	RawAccuracy       *float64 `json:"rawAccuracy"`
}
type IntelligenceOverview struct {
	ReleaseStatus         string                      `json:"releaseStatus"`
	PathID                string                      `json:"pathId"`
	SubjectID             string                      `json:"subjectId"`
	FromAt                time.Time                   `json:"fromAt"`
	AsOf                  time.Time                   `json:"asOf"`
	MinimumCohort         int                         `json:"minimumCohort"`
	TargetPopulationKnown bool                        `json:"targetPopulationKnown"`
	Sources               []IntelligenceSourceSummary `json:"sources"`
}

// Skill rows represent qualified observed sample performance, never the
// unpublished goal or all eligible students. Suppressed rows have null metrics.
type IntelligenceSkillsQuery struct {
	IntelligenceQuery
	Source      string
	Page, Limit int
}
type IntelligenceSkillRow struct {
	SkillID              string   `json:"skillId"`
	Name                 string   `json:"name"`
	Kind                 string   `json:"kind"`
	Suppressed           bool     `json:"suppressed"`
	QualifiedStudents    *int     `json:"qualifiedStudents"`
	UniqueResponses      *int     `json:"uniqueResponses"`
	MeanObservedAccuracy *float64 `json:"meanObservedAccuracy"`
}
type IntelligenceSkillsPage struct {
	ReleaseStatus  string                 `json:"releaseStatus"`
	PathID         string                 `json:"pathId"`
	SubjectID      string                 `json:"subjectId"`
	Source         string                 `json:"source"`
	FromAt         time.Time              `json:"fromAt"`
	AsOf           time.Time              `json:"asOf"`
	MinimumCohort  int                    `json:"minimumCohort"`
	MinimumAnswers int                    `json:"minimumAnswers"`
	Page           int                    `json:"page"`
	Limit          int                    `json:"limit"`
	HasMore        bool                   `json:"hasMore"`
	Items          []IntelligenceSkillRow `json:"items"`
}
