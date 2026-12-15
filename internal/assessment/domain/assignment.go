package domain

import "time"

type AssignmentStatus string

const (
	AssignmentActive    AssignmentStatus = "active"
	AssignmentClosed    AssignmentStatus = "closed"
	AssignmentCancelled AssignmentStatus = "cancelled"
)

type Assignment struct {
	ID                  string           `json:"id"`
	AssessmentID        string           `json:"assessmentId"`
	AssessmentVersion   int              `json:"assessmentVersion"`
	SchoolID            string           `json:"schoolId"`
	Status              AssignmentStatus `json:"status"`
	OpensAt             *time.Time       `json:"opensAt"`
	ClosesAt            *time.Time       `json:"closesAt"`
	MaxAttemptsOverride *int             `json:"maxAttemptsOverride"`
	SupervisorMessage   string           `json:"supervisorMessage"`
	UserIDs             []string         `json:"userIds"`
	ClassIDs            []string         `json:"classIds"`
	CreatedAt           time.Time        `json:"createdAt"`
	UpdatedAt           time.Time        `json:"updatedAt"`
}
type AssignmentWrite struct {
	SchoolID            string     `json:"schoolId"`
	OpensAt             *time.Time `json:"opensAt"`
	ClosesAt            *time.Time `json:"closesAt"`
	MaxAttemptsOverride *int       `json:"maxAttemptsOverride"`
	SupervisorMessage   string     `json:"supervisorMessage"`
	UserIDs             []string   `json:"userIds"`
	ClassIDs            []string   `json:"classIds"`
}
type AssignmentPage struct {
	Items   []Assignment `json:"items"`
	Page    int          `json:"page"`
	Limit   int          `json:"limit"`
	HasMore bool         `json:"hasMore"`
}

// AssignmentResultSummary is the directing staff member's aggregate view of
// one directed assignment, scoped to the classes the actor may see.
// AverageScore is the mean of each submitted student's latest submitted
// attempt on this assignment; it is nil until someone submits.
type AssignmentResultSummary struct {
	AssignmentID      string   `json:"assignmentId"`
	AssessmentID      string   `json:"assessmentId"`
	SchoolID          string   `json:"schoolId"`
	TargetCount       int      `json:"targetCount"`
	SubmittedCount    int      `json:"submittedCount"`
	ParticipationRate float64  `json:"participationRate"`
	AverageScore      *float64 `json:"averageScore"`
	HighestScore      *float64 `json:"highestScore"`
	LowestScore       *float64 `json:"lowestScore"`
	PassedCount       int      `json:"passedCount"`
}

// AssignmentResultStudent is one visible targeted student's reflection row:
// identity, submission status and latest submitted score only. It never
// carries answers, explanations or keys.
type AssignmentResultStudent struct {
	StudentID    string     `json:"studentId"`
	StudentName  string     `json:"studentName"`
	ClassName    string     `json:"className"`
	Status       string     `json:"status"` // submitted | in_progress | not_started
	Score        *float64   `json:"score"`
	Passed       *bool      `json:"passed"`
	AttemptCount int        `json:"attemptCount"`
	SubmittedAt  *time.Time `json:"submittedAt"`
}

type AssignmentResultStudentPage struct {
	Items   []AssignmentResultStudent `json:"items"`
	Page    int                       `json:"page"`
	Limit   int                       `json:"limit"`
	Total   int                       `json:"total"`
	HasMore bool                      `json:"hasMore"`
}

type LearnerAssignment struct {
	AssignmentID      string     `json:"assignmentId"`
	AssessmentID      string     `json:"assessmentId"`
	AssessmentVersion int        `json:"assessmentVersion"`
	Title             string     `json:"title"`
	SchoolID          string     `json:"schoolId"`
	OpensAt           *time.Time `json:"opensAt"`
	ClosesAt          *time.Time `json:"closesAt"`
	SupervisorMessage string     `json:"supervisorMessage"`
	AttemptCount      int        `json:"attemptCount"`
	MaxAttempts       int        `json:"maxAttempts"`
	CanStart          bool       `json:"canStart"`
}
