package domain

import "time"

// StudentLiveSession is a compact invitation projection, never an assessment or PIN payload.
type StudentLiveSession struct {
	ID          string    `json:"id"`
	SchoolName  string    `json:"schoolName"`
	ClassName   string    `json:"className"`
	SubjectName string    `json:"subjectName"`
	TeacherName string    `json:"teacherName"`
	StartedAt   time.Time `json:"startedAt"`
}
