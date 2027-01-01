package domain

type ClassroomQuestion struct {
	ID                     string
	Version                int
	PathCode               string
	QuestionType           QuestionType
	TextContent            string
	Passage                string
	LearnerPresentation    *LearnerPresentation
	ImageAssetID           string
	ImageAlt               string
	OptionsEmbeddedInImage bool
	CorrectOptionIndex     *int
	Explanation            string
	Difficulty             string
	SkillIDs               []string
	Options                []Option
}

type ClassroomQuestionSummary struct {
	ID           string
	Version      int
	QuestionType QuestionType
	TextContent  string
	Difficulty   string
}

type ClassroomQuestionPage struct {
	Items   []ClassroomQuestionSummary
	Page    int
	Limit   int
	HasMore bool
}

// ClassroomScope restricts approved question access to the selected school and teacher.
// SkillID optionally narrows the list to one existing platform skill of
// the same subject; empty means no skill filter.
type ClassroomScope struct{ SchoolID, TeacherID, SkillID string }
