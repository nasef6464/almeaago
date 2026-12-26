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
