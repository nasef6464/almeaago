package domain

import (
	"encoding/json"

	"github.com/nasef6464/almeaago/internal/shared/questionpresentation"
)

// LearnerPresentation is the explicitly public part of sourceMeta. The
// shared projection also serves authorized school and assessment readers;
// this alias preserves QuestionBank's existing domain API.
type LearnerPresentation = questionpresentation.LearnerPresentation

var ErrInvalidLearnerPresentation = questionpresentation.ErrInvalidLearnerPresentation

func ParseLearnerPresentation(source json.RawMessage) (*LearnerPresentation, error) {
	return questionpresentation.ParseLearnerPresentation(source)
}
