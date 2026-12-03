package domain

// Collection classifies bank entries without changing their skill, academic
// section, content version or scoring identity.
type Collection struct {
	ID           string `json:"id"`
	PathID       string `json:"pathId"`
	SubjectID    string `json:"subjectId"`
	Name         string `json:"name"`
	Color        string `json:"color"`
	ShowPractice bool   `json:"showPractice"`
	ShowSkills   bool   `json:"showSkills"`
	ShowExams    bool   `json:"showExams"`
	ShowMocks    bool   `json:"showMocks"`
}
