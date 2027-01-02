package domain

// StemDuplicateInput carries only the scope and normalized authored stem.
type StemDuplicateInput struct {
	PathID            string `json:"pathId"`
	SubjectID         string `json:"subjectId"`
	Text              string `json:"text"`
	ExcludeQuestionID string `json:"excludeQuestionId,omitempty"`
}

type StemDuplicateWarning struct {
	Index       int  `json:"index"`
	Existing    bool `json:"existing"`
	WithinBatch bool `json:"withinBatch"`
	// DuplicateChoices flags two visible choices with identical content.
	// Advisory only: source-faithful duplicates must remain importable.
	DuplicateChoices bool `json:"duplicateChoices,omitempty"`
}
