package domain

import "time"

type InterventionStatus string

const (
	InterventionDraft     InterventionStatus = "draft"
	InterventionActive    InterventionStatus = "active"
	InterventionCompleted InterventionStatus = "completed"
	InterventionCancelled InterventionStatus = "cancelled"
)

func ValidInterventionStatus(v InterventionStatus) bool {
	return v == InterventionActive || v == InterventionCompleted || v == InterventionCancelled
}

type InterventionEvidence struct {
	EvidenceCount int        `json:"evidenceCount"`
	Correct       int        `json:"correct"`
	Accuracy      *float64   `json:"accuracy"`
	MeasuredAt    *time.Time `json:"measuredAt,omitempty"`
}

type InterventionCreate struct {
	SchoolID             string     `json:"schoolId"`
	ClassID              string     `json:"classId"`
	StudentID            string     `json:"studentId"`
	PathID               string     `json:"pathId"`
	SubjectID            string     `json:"subjectId"`
	SkillID              string     `json:"skillId"`
	FollowUpAt           *time.Time `json:"followUpAt"`
	RemediationThreshold *float64   `json:"remediationThreshold"`
	MinimumEvidence      int        `json:"minimumEvidence"`
}

type InterventionPreview struct {
	StartDate          string `json:"startDate"`
	EndDate            string `json:"endDate"`
	DailyMinutes       int    `json:"dailyMinutes"`
	PreferredStartTime string `json:"preferredStartTime"`
	MinimumEvidence    int    `json:"minimumEvidence"`
}

type InterventionDraftSettings struct {
	ExpectedUpdatedAt    time.Time  `json:"expectedUpdatedAt"`
	FollowUpAt           *time.Time `json:"followUpAt"`
	RemediationThreshold *float64   `json:"remediationThreshold"`
	MinimumEvidence      int        `json:"minimumEvidence"`
}

type InterventionPatch struct {
	ExpectedUpdatedAt    time.Time          `json:"expectedUpdatedAt"`
	Status               InterventionStatus `json:"status"`
	FollowUpAt           *time.Time         `json:"followUpAt"`
	RemediationThreshold *float64           `json:"remediationThreshold"`
	MinimumEvidence      int                `json:"minimumEvidence"`
}

type SchoolIntervention struct {
	ID                   string                  `json:"id"`
	SchoolID             string                  `json:"schoolId"`
	ClassID              string                  `json:"classId"`
	StudentID            string                  `json:"studentId"`
	StudentName          string                  `json:"studentName,omitempty"`
	PathID               string                  `json:"pathId"`
	SubjectID            string                  `json:"subjectId"`
	SkillID              string                  `json:"skillId"`
	SkillName            string                  `json:"skillName,omitempty"`
	ActionType           string                  `json:"actionType"`
	StudyPlanID          string                  `json:"studyPlanId"`
	Status               InterventionStatus      `json:"status"`
	AssignedBy           string                  `json:"assignedBy"`
	FollowUpAt           *time.Time              `json:"followUpAt"`
	RemediationThreshold *float64                `json:"remediationThreshold"`
	MinimumEvidence      int                     `json:"minimumEvidence"`
	Baseline             InterventionEvidence    `json:"baseline"`
	Outcome              *InterventionEvidence   `json:"outcome,omitempty"`
	SchoolComparison     *InterventionComparison `json:"schoolComparison,omitempty"`
	CreatedAt            time.Time               `json:"createdAt"`
	UpdatedAt            time.Time               `json:"updatedAt"`
	ActivatedAt          *time.Time              `json:"activatedAt,omitempty"`
}

type InterventionPage struct {
	Items   []SchoolIntervention `json:"items"`
	Page    int                  `json:"page"`
	Limit   int                  `json:"limit"`
	HasMore bool                 `json:"hasMore"`
}

type InterventionOutcome struct {
	Intervention SchoolIntervention `json:"intervention"`
	InterventionComparison
}

type InterventionComparison struct {
	Confidence   string   `json:"confidence"`
	Delta        *float64 `json:"delta,omitempty"`
	ThresholdMet *bool    `json:"thresholdMet,omitempty"`
}

func CompareIntervention(intervention SchoolIntervention) InterventionComparison {
	comparison := InterventionComparison{Confidence: "insufficient"}
	after := intervention.Outcome
	baseline := intervention.Baseline
	if after == nil || after.EvidenceCount < intervention.MinimumEvidence ||
		after.Accuracy == nil || baseline.Accuracy == nil ||
		(intervention.ActivatedAt != nil && baseline.EvidenceCount < intervention.MinimumEvidence) {
		return comparison
	}
	comparison.Confidence = "measured"
	delta := *after.Accuracy - *baseline.Accuracy
	comparison.Delta = &delta
	if threshold := intervention.RemediationThreshold; threshold != nil {
		met := *after.Accuracy >= *threshold
		comparison.ThresholdMet = &met
	}
	return comparison
}

func CanCloseSchoolIntervention(intervention SchoolIntervention) bool {
	return intervention.Status == InterventionActive && intervention.ActivatedAt != nil &&
		intervention.Outcome != nil && intervention.Outcome.MeasuredAt != nil &&
		CompareIntervention(intervention).Confidence == "measured"
}
