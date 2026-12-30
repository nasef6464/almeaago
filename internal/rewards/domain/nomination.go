package domain

import "time"

// A review-only school nomination. It neither measures academic attainment nor
// confers a reward, benefit, financial claim or entitlement.
type Nomination struct {
	ID          string     `json:"id"`
	SchoolID    string     `json:"schoolId"`
	ClassID     string     `json:"classId"`
	SubjectID   string     `json:"subjectId"`
	StudentID   string     `json:"studentId"`
	TeacherID   string     `json:"teacherId"`
	Reason      string     `json:"reason"`
	Status      string     `json:"status"`
	CreatedAt   time.Time  `json:"createdAt"`
	FinishedAt  *time.Time `json:"finishedAt,omitempty"`
	StudentName string     `json:"studentName,omitempty"`
	ClassName   string     `json:"className,omitempty"`
	SubjectName string     `json:"subjectName,omitempty"`
}
type NominationInput struct {
	SchoolID  string `json:"schoolId"`
	ClassID   string `json:"classId"`
	SubjectID string `json:"subjectId"`
	StudentID string `json:"studentId"`
	Reason    string `json:"reason"`
	RequestID string `json:"requestId"`
}
