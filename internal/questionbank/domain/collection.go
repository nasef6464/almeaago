package domain

// Collection classifies bank entries without changing their skill, academic
// section, content version or scoring identity.
type Collection struct {
	Rule           *CollectionRule `json:"rule,omitempty"`
	ID             string          `json:"id"`
	PathID         string          `json:"pathId"`
	SubjectID      string          `json:"subjectId"`
	Name           string          `json:"name"`
	Description    string          `json:"description"`
	Color          string          `json:"color"`
	SortOrder      int             `json:"sortOrder"`
	IsArchived     bool            `json:"isArchived"`
	QuestionCount  int             `json:"questionCount"`
	ShowPractice   bool            `json:"showPractice"`
	ShowSkills     bool            `json:"showSkills"`
	ShowExams      bool            `json:"showExams"`
	ShowMocks      bool            `json:"showMocks"`
	ShowLibrary    bool            `json:"showLibrary"`
	ShowLibrarySet bool            `json:"-"`
	DescriptionSet bool            `json:"-"`
	SortOrderSet   bool            `json:"-"`
	IsArchivedSet  bool            `json:"-"`
}

// CollectionRule matches metadata on the current question version.
// Empty fields are ignored; when both are present they must both match.
// Omission preserves an existing rule when an older client updates a bank.
type CollectionRule struct {
	Source string `json:"source"`
	Year   *int   `json:"year"`
}
