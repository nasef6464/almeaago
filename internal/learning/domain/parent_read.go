package domain

import "time"

type ParentWeakSkill struct {
	PathID            string    `json:"pathId"`
	SubjectID         string    `json:"subjectId"`
	SkillID           string    `json:"skillId"`
	SkillName         string    `json:"skillName"`
	Mastery           float64   `json:"mastery"`
	Status            string    `json:"status"`
	Attempts          int       `json:"attempts"`
	EvidenceCount     int       `json:"evidenceCount"`
	RecommendedAction string    `json:"recommendedAction"`
	LastEvidenceAt    time.Time `json:"lastEvidenceAt"`
}

type ParentStudentLearningSnapshot struct {
	StudentID  string
	WeakSkills []ParentWeakSkill
}

// ParentSchoolSupport is the family-facing summary of an approved school plan.
type ParentSchoolSupport struct {
	SchoolName string             `json:"schoolName"`
	SkillName  string             `json:"skillName"`
	Status     InterventionStatus `json:"status"`
	AssignedAt time.Time          `json:"assignedAt"`
	FollowUpAt *time.Time         `json:"followUpAt,omitempty"`
}
