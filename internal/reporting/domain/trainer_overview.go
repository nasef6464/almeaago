package domain

type TrainerCourseCounts struct {
	Total         int `json:"total"`
	Draft         int `json:"draft"`
	PendingReview int `json:"pendingReview"`
	Approved      int `json:"approved"`
	Rejected      int `json:"rejected"`
}

type TrainerSkillMastery struct {
	SkillID           string         `json:"skillId"`
	SkillName         string         `json:"skillName"`
	EvidenceCount     int            `json:"evidenceCount"`
	QualifiedStudents int            `json:"qualifiedStudents"`
	Source            string         `json:"source"`
	Mastery           float64        `json:"mastery"`
	Status            EvidenceStatus `json:"status"`
}

type TrainerRevenueSummary struct {
	Available   bool   `json:"available"`
	AmountMinor *int64 `json:"amountMinor,omitempty"`
	Currency    string `json:"currency,omitempty"`
	Reason      string `json:"reason"`
}

type TrainerOverview struct {
	SkillReleaseStatus string                `json:"skillReleaseStatus"`
	Courses            TrainerCourseCounts   `json:"courses"`
	EnrolledStudents   int                   `json:"enrolledStudents"`
	CompletionRate     *float64              `json:"completionRate"`
	CompletedLessons   int                   `json:"completedLessons"`
	QuizAttempts       int                   `json:"quizAttempts"`
	PassedAttempts     int                   `json:"passedAttempts"`
	AverageQuizScore   *float64              `json:"averageQuizScore"`
	LiveSessionsCount  int                   `json:"liveSessionsCount"`
	QuizzesCount       int                   `json:"quizzesCount"`
	QuestionsCount     int                   `json:"questionsCount"`
	Skills             []TrainerSkillMastery `json:"skills"`
	Revenue            TrainerRevenueSummary `json:"revenue"`
}
