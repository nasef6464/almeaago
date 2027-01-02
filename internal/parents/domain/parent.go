package domain

import (
	"errors"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

var (
	ErrForbidden = errors.New("parent operation forbidden")
	ErrNotFound  = errors.New("parent resource not found")
	ErrConflict  = errors.New("parent resource conflict")
)

type LinkedStudent struct {
	StudentID string   `json:"studentId"`
	Name      string   `json:"name"`
	AvatarURL string   `json:"avatarUrl"`
	SchoolIDs []string `json:"schoolIds"`
}

type ChildSummary struct {
	LinkedStudent
	WeeklyStudyMinutes    int                              `json:"weeklyStudyMinutes"`
	WeeklyAssessmentCount int                              `json:"weeklyAssessmentCount"`
	WeeklyAverageScore    float64                          `json:"weeklyAverageScore"`
	RecentResults         []assessment.ParentResultSummary `json:"recentResults"`
	WeakSkills            []learning.ParentWeakSkill       `json:"weakSkills"`
	NextAction            string                           `json:"nextAction"`
	HasLearningEvidence   bool                             `json:"hasLearningEvidence"`
}

type DashboardSummary struct {
	TotalChildren         int     `json:"totalChildren"`
	VisibleChildren       int     `json:"visibleChildren"`
	WeeklyAssessmentCount int     `json:"weeklyAssessmentCount"`
	WeeklyAverageScore    float64 `json:"weeklyAverageScore"`
	WeakSkills            int     `json:"weakSkills"`
}

type Dashboard struct {
	Children []ChildSummary   `json:"children"`
	Summary  DashboardSummary `json:"summary"`
	Page     int              `json:"page"`
	Limit    int              `json:"limit"`
	HasMore  bool             `json:"hasMore"`
}

type WeeklyChildReport struct {
	LinkedStudent
	AssessmentCount int                        `json:"assessmentCount"`
	AverageScore    float64                    `json:"averageScore"`
	StudyMinutes    int                        `json:"studyMinutes"`
	WeakSkills      []learning.ParentWeakSkill `json:"weakSkills"`
	NextAction      string                     `json:"nextAction"`
}

type WeeklyReport struct {
	PeriodStart time.Time           `json:"periodStart"`
	PeriodEnd   time.Time           `json:"periodEnd"`
	Children    []WeeklyChildReport `json:"children"`
	Page        int                 `json:"page"`
	Limit       int                 `json:"limit"`
	HasMore     bool                `json:"hasMore"`
}

type PaymentApproval struct {
	ID                   string    `json:"id"`
	StudentID            string    `json:"studentId"`
	StudentName          string    `json:"studentName"`
	ProductID            string    `json:"productId"`
	ProductName          string    `json:"productName"`
	ProductType          string    `json:"productType"`
	FinalAmountMinor     int64     `json:"finalAmountMinor"`
	Currency             string    `json:"currency"`
	Status               string    `json:"status"`
	ParentApprovalStatus string    `json:"parentApprovalStatus"`
	Revision             int       `json:"revision"`
	CreatedAt            time.Time `json:"createdAt"`
}

type WeeklyReportSendResult struct {
	OK               bool   `json:"ok"`
	OperationID      string `json:"operationId,omitempty"`
	CampaignID       string `json:"campaignId,omitempty"`
	Recipients       int    `json:"recipients"`
	Created          int    `json:"created"`
	Parts            int    `json:"parts"`
	StudentsReported int    `json:"studentsReported"`
	Replayed         bool   `json:"replayed,omitempty"`
	Message          string `json:"message,omitempty"`
}

// WeeklyReportOperation is the durable snapshot of one manual send intent.
// Bodies are frozen at first claim so a resume after data changes still
// sends exactly the remaining parts of the original report.
type WeeklyReportOperation struct {
	Bodies           []string
	StudentsReported int
	Completed        bool
	Result           WeeklyReportSendResult
}

type UnlinkStudentResult struct {
	StudentID  string    `json:"studentId"`
	Message    string    `json:"message"`
	UnlinkedAt time.Time `json:"unlinkedAt"`
	UndoUntil  time.Time `json:"undoUntil"`
}

type RecentlyUnlinkedStudent struct {
	StudentID  string    `json:"studentId"`
	Name       string    `json:"name"`
	UnlinkedAt time.Time `json:"unlinkedAt"`
	UndoUntil  time.Time `json:"undoUntil"`
}
