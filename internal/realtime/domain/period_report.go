package domain

type PeriodReportFilter struct {
	ActorID, Role, SchoolID, ClassID, SubjectID, StudentID string
	Days, Page                                             int
}
type PeriodReportRow struct {
	StudentID        string `json:"studentId"`
	StudentName      string `json:"studentName"`
	ClassID          string `json:"classId"`
	ClassName        string `json:"className"`
	SubjectID        string `json:"subjectId"`
	SubjectName      string `json:"subjectName"`
	TeacherID        string `json:"teacherId"`
	TeacherName      string `json:"teacherName"`
	Sessions         int    `json:"sessions"`
	Joined           int    `json:"joined"`
	EvidenceSessions int    `json:"evidenceSessions"`
	Answered         int    `json:"answered"`
	Correct          int    `json:"correct"`
	Unanswered       int    `json:"unanswered"`
}
type PeriodReport struct {
	Rows    []PeriodReportRow `json:"rows"`
	Page    int               `json:"page"`
	HasMore bool              `json:"hasMore"`
	Days    int               `json:"days"`
}
