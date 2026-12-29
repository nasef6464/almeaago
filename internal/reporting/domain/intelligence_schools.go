package domain

import "time"

type IntelligenceSchoolsQuery struct {
	IntelligenceQuery
	Page, Limit int
}
type IntelligenceSchoolRow struct {
	SchoolID                       string `json:"schoolId"`
	SchoolName                     string `json:"schoolName"`
	Suppressed                     bool   `json:"suppressed"`
	InterventionStudents           *int   `json:"interventionStudents"`
	Interventions                  *int   `json:"interventions"`
	StudentsWithRecordedOutcome    *int   `json:"studentsWithRecordedOutcome"`
	StudentsWithoutRecordedOutcome *int   `json:"studentsWithoutRecordedOutcome"`
}
type IntelligenceSchoolsPage struct {
	ReleaseStatus string                  `json:"releaseStatus"`
	PathID        string                  `json:"pathId"`
	SubjectID     string                  `json:"subjectId"`
	FromAt        time.Time               `json:"fromAt"`
	AsOf          time.Time               `json:"asOf"`
	MinimumCohort int                     `json:"minimumCohort"`
	Page          int                     `json:"page"`
	Limit         int                     `json:"limit"`
	HasMore       bool                    `json:"hasMore"`
	Items         []IntelligenceSchoolRow `json:"items"`
}
