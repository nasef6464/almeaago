package domain

import "time"

// QuestionNote is the question-bank staff read model. It intentionally omits
// the student and attempt identities, which are not needed to fix the content.
type QuestionNote struct {
	ID              string    `json:"id"`
	QuestionID      string    `json:"questionId"`
	QuestionCode    string    `json:"questionCode"`
	QuestionVersion int       `json:"questionVersion"`
	Stem            string    `json:"stem"`
	Note            string    `json:"note"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

// QuestionNoteGroup describes one immutable reported version, not a student.
type QuestionNoteGroup struct {
	QuestionID      string    `json:"questionId"`
	QuestionCode    string    `json:"questionCode"`
	QuestionVersion int       `json:"questionVersion"`
	CurrentVersion  int       `json:"currentVersion"`
	Stem            string    `json:"stem"`
	NoteCount       int       `json:"noteCount"`
	UpdatedAt       time.Time `json:"updatedAt"`
	Status          string    `json:"status"`
	Revision        int       `json:"revision"`
}

type QuestionNoteDetail struct {
	ID              string    `json:"id"`
	Note            string    `json:"note"`
	AssessmentTitle string    `json:"assessmentTitle"`
	UpdatedAt       time.Time `json:"updatedAt"`
}
