package domain

import "time"

type IntelligenceGoalsQuery struct {
	PathID, SubjectID      string
	Page, Limit            int
	AsOf                   time.Time
	SuppressLearnerMetrics bool
}
type IntelligenceGoalRow struct {
	GoalID                   string     `json:"goalId"`
	Version                  string     `json:"version"`
	PolicyVersion            string     `json:"policyVersion"`
	PublishedAt              *time.Time `json:"publishedAt"`
	TotalTargetSkills        int        `json:"totalTargetSkills"`
	SubjectTargetSkills      int        `json:"subjectTargetSkills"`
	MinimumEvidence          int        `json:"minimumEvidence"`
	MaxEvidenceAgeDays       int        `json:"maxEvidenceAgeDays"`
	RequiresReviewedFamilies bool       `json:"requiresReviewedFamilies"`
}
type IntelligenceGoalsPage struct {
	ReleaseStatus             string                `json:"releaseStatus"`
	PathID                    string                `json:"pathId"`
	SubjectID                 string                `json:"subjectId"`
	AsOf                      time.Time             `json:"asOf"`
	Page                      int                   `json:"page"`
	Limit                     int                   `json:"limit"`
	HasMore                   bool                  `json:"hasMore"`
	Items                     []IntelligenceGoalRow `json:"items"`
	PublishedVersions         int                   `json:"publishedVersions"`
	DraftVersions             int                   `json:"draftVersions"`
	PlansSuppressed           bool                  `json:"plansSuppressed"`
	MinimumCohort             int                   `json:"minimumCohort"`
	ActivePlanStudents        *int                  `json:"activePlanStudents"`
	ActivePlans               *int                  `json:"activePlans"`
	UpcomingMinutes           *int64                `json:"upcomingMinutes"`
	GoalCoverageShadowEnabled bool                  `json:"goalCoverageShadowEnabled"`
}
