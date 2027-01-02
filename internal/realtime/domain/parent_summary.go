package domain

import "time"

// ParentClassroomSession is one ended smart-classroom session as a linked
// parent may see it: only their own child's attendance and answer totals,
// never other students, selected options, or answer keys.
type ParentClassroomSession struct {
	SessionID        string     `json:"sessionId"`
	SchoolName       string     `json:"schoolName"`
	ClassName        string     `json:"className"`
	SubjectName      string     `json:"subjectName"`
	TeacherName      string     `json:"teacherName"`
	Day              string     `json:"day"`
	Period           *int       `json:"period"`
	StartedAt        *time.Time `json:"startedAt"`
	EndedAt          *time.Time `json:"endedAt"`
	AttendanceStatus string     `json:"attendanceStatus"`
	Joined           bool       `json:"joined"`
	// JoinedMethod is display-only (pin/qr/dashboard_cta); no remote policy.
	JoinedMethod string `json:"joinedMethod"`
	Questions    int    `json:"questions"`
	Answered     int    `json:"answered"`
	Correct      int    `json:"correct"`
}
