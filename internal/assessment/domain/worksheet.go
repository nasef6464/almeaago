package domain

import "errors"

const WorksheetMaxQuestions = 100

var ErrWorksheetUnsupported = errors.New("worksheet contains unsupported question content")
var ErrWorksheetTooLarge = errors.New("worksheet exceeds printable limits")

// Worksheet is staff-only source-pinned print material, never a learner attempt.
// AnswerKey is omitted unless the staff caller explicitly requests the key.
type Worksheet struct {
	AssessmentID      string            `json:"assessmentId"`
	Revision          int               `json:"revision"`
	AssessmentVersion int               `json:"assessmentVersion"`
	SchoolID          string            `json:"schoolId"`
	SchoolName        string            `json:"schoolName"`
	Title             string            `json:"title"`
	Description       string            `json:"description,omitempty"`
	PathCode          string            `json:"pathCode"`
	SubjectName       string            `json:"subjectName"`
	Questions         []LearnerQuestion `json:"questions"`
	AnswerKey         []WorksheetAnswer `json:"answerKey,omitempty"`
}
type WorksheetAnswer struct {
	QuestionID         string `json:"questionId"`
	QuestionVersion    int    `json:"questionVersion"`
	CorrectOptionIndex int    `json:"correctOptionIndex"`
}
