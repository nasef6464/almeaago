package domain

// ScheduleAssignmentOption is the minimal staff picker projection. It exposes
// no class roster, contact details, availability assertion or learning records.
type ScheduleAssignmentOption struct {
	AssignmentID string `json:"assignmentId"`
	TeacherID    string `json:"teacherId"`
	TeacherName  string `json:"teacherName"`
}
