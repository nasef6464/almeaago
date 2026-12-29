package domain

// ContentQualityQuery reports published platform question inventory in exactly
// one active subject. This is a content diagnostic, not learner readiness.
type ContentQualityQuery struct {
	PathID, SubjectID string
	Page, Limit       int
}

type ContentQualitySkill struct {
	SkillID                string `json:"skillId"`
	Name                   string `json:"name"`
	Kind                   string `json:"kind"`
	HasActiveChildren      bool   `json:"hasActiveChildren"`
	PublishedQuestionCount int    `json:"publishedQuestionCount"`
}

type ContentQualityPage struct {
	PathID                      string                `json:"pathId"`
	SubjectID                   string                `json:"subjectId"`
	PublishedQuestions          int                   `json:"publishedQuestions"`
	QuestionsWithoutDirectSkill int                   `json:"questionsWithoutDirectSkill"`
	ActiveSkills                int                   `json:"activeSkills"`
	SkillsWithoutQuestions      int                   `json:"skillsWithoutQuestions"`
	Page                        int                   `json:"page"`
	Limit                       int                   `json:"limit"`
	HasMore                     bool                  `json:"hasMore"`
	Items                       []ContentQualitySkill `json:"items"`
}
