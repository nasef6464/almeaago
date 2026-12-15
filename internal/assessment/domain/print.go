package domain

import "errors"

// ErrPrintTooLarge bounds one print request so a huge assessment cannot
// produce an unbounded payload (bandwidth guard).
var ErrPrintTooLarge = errors.New("assessment too large to print")

// MaxPrintQuestions is the print slice limit; larger assessments are
// refused with a clear Arabic message instead of a heavy payload.
const MaxPrintQuestions = 200

type PrintVariant string

const (
	PrintStudent   PrintVariant = "student"
	PrintAnswerKey PrintVariant = "answer-key"
)

func ValidPrintVariant(v PrintVariant) bool {
	return v == PrintStudent || v == PrintAnswerKey
}

// PrintDocument is one printable copy of a pinned assessment version.
// The student variant never carries CorrectOptionIndex or Explanation:
// the repository does not select them, so they are absent from the payload
// rather than merely hidden in the UI.
type PrintDocument struct {
	AssessmentID string          `json:"assessmentId"`
	Code         string          `json:"code"`
	Title        string          `json:"title"`
	Version      int             `json:"version"`
	Variant      PrintVariant    `json:"variant"`
	SchoolName   string          `json:"schoolName,omitempty"`
	SubjectName  string          `json:"subjectName,omitempty"`
	Sections     []PrintSection  `json:"sections"`
	Questions    []PrintQuestion `json:"questions"`
}

type PrintSection struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	SortOrder int    `json:"sortOrder"`
}

type PrintQuestion struct {
	Number             int           `json:"number"`
	SectionID          string        `json:"sectionId,omitempty"`
	Type               string        `json:"type"`
	Text               string        `json:"text"`
	ImageURL           string        `json:"imageUrl,omitempty"`
	ImageAlt           string        `json:"imageAlt,omitempty"`
	OptionsInImage     bool          `json:"optionsInImage,omitempty"`
	Points             float64       `json:"points"`
	Options            []PrintOption `json:"options"`
	CorrectOptionIndex *int          `json:"correctOptionIndex,omitempty"`
	Explanation        string        `json:"explanation,omitempty"`
}

type PrintOption struct {
	Index int    `json:"index"`
	Text  string `json:"text"`
}
