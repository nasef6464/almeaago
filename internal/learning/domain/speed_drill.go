package domain

// Daily speed drill contract: the pre-attempt question carries no answer key
// and no speed trick. Both arrive only in SpeedDrillGradeResult, and only
// after the learner's single daily attempt has been persisted server-side
// (one row per student/day). Re-submitting returns that stored attempt
// unchanged, so grading cannot be replayed with different answers to learn
// the key. The attempt records no mastery evidence, reward or ranking.
type SpeedDrillQuestion struct {
	ID            string   `json:"id"`
	Question      string   `json:"question"`
	Category      string   `json:"category"`
	Skill         string   `json:"skill"`
	Options       []string `json:"options"`
	TargetSeconds int      `json:"targetSeconds"`
}

type SpeedDrillDay struct {
	DateKey   string               `json:"dateKey"`
	Questions []SpeedDrillQuestion `json:"questions"`
	// Attempt is today's already-persisted attempt, when one exists. It is
	// the only path by which the key/trick may accompany the questions.
	Attempt *SpeedDrillGradeResult `json:"attempt,omitempty"`
}

type SpeedDrillGradeWrite struct {
	DateKey string `json:"dateKey"`
	Answers []int  `json:"answers"`
}

type SpeedDrillGradeItem struct {
	QuestionID          string `json:"questionId"`
	SelectedOptionIndex int    `json:"selectedOptionIndex"`
	Correct             bool   `json:"correct"`
	CorrectOptionIndex  int    `json:"correctOptionIndex"`
	SpeedTrick          string `json:"speedTrick"`
}

type SpeedDrillGradeResult struct {
	DateKey        string                `json:"dateKey"`
	Score          int                   `json:"score"`
	TotalQuestions int                   `json:"totalQuestions"`
	Items          []SpeedDrillGradeItem `json:"items"`
	// Recorded is true only when this submission created the stored
	// attempt. Idempotent replays and the saved attempt on today's drill
	// carry false, so the client cannot claim a daily reward twice.
	Recorded bool `json:"recorded"`
}
