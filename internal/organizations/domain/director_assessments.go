package domain

import "github.com/nasef6464/almeaago/internal/shared/questionpresentation"

// SchoolDirectorAssessment follows the read-only Node director cards contract.
// The optional due date remains absent: PostgreSQL assignments can have
// multiple different close windows, which cannot be collapsed faithfully.
type SchoolDirectorAssessment struct {
	ID             string   `json:"id"`
	Title          string   `json:"title"`
	SubjectID      string   `json:"subjectId,omitempty"`
	TargetGroupIDs []string `json:"targetGroupIds"`
	IsPublished    bool     `json:"isPublished"`
}

type DirectorAssessmentWorkspace struct {
	Assessments []SchoolDirectorAssessment `json:"assessments"`
	Classes     []DirectorOverviewClass    `json:"classes"`
	// AssessmentsTruncated is exact (probed with one extra row): true only
	// when more than the 100 returned assessments exist for this school.
	AssessmentsTruncated bool `json:"assessmentsTruncated"`
}

type DirectorAssessmentSectionInput struct {
	Title            string   `json:"title"`
	SubjectID        string   `json:"subjectId"`
	TimeLimitMinutes *int     `json:"timeLimitMinutes,omitempty"`
	Domain           string   `json:"domain,omitempty"`
	StrictLock       *bool    `json:"strictLock,omitempty"`
	QuestionIDs      []string `json:"questionIds"`
}

type DirectorAssessmentSectionView struct {
	ID               string   `json:"id"`
	Title            string   `json:"title"`
	SubjectID        string   `json:"subjectId,omitempty"`
	SortOrder        int      `json:"sortOrder"`
	TimeLimitMinutes *int     `json:"timeLimitMinutes,omitempty"`
	Domain           string   `json:"domain"`
	StrictLock       bool     `json:"strictLock"`
	QuestionIDs      []string `json:"questionIds"`
}

// DirectorAssessmentCreate is the server-validated school director creation
// command; the caller cannot choose owner ID, publication policy or creator.
type DirectorAssessmentCreate struct {
	Title                 string
	ClassID               string
	ClassIDs              []string
	StudentIDs            []string
	TargetScope           string
	PathID                string
	SubjectID             string
	QuestionIDs           []string
	RequestKey            string
	Settings              *DirectorAssessmentSettings
	AssessmentKind        string
	NormalMode            string
	PracticeFeedbackMode  string
	MockCategory          string
	MockTargetScore       *float64
	MockStrictSectionLock *bool
	MockPresentationMode  string
	Sections              []DirectorAssessmentSectionInput
}

// Optional settings match the legacy unified test creator. Pointer fields
// preserve explicit false/zero independently of the PostgreSQL defaults.
type DirectorAssessmentSettings struct {
	MaxAttempts             *int     `json:"maxAttempts,omitempty"`
	PassingScore            *float64 `json:"passingScore,omitempty"`
	TimeLimitMinutes        *int     `json:"timeLimitMinutes,omitempty"`
	OptionLayout            *string  `json:"optionLayout,omitempty"`
	RandomizeQuestions      *bool    `json:"randomizeQuestions,omitempty"`
	RandomizeOptions        *bool    `json:"randomizeOptions,omitempty"`
	ShowProgressBar         *bool    `json:"showProgressBar,omitempty"`
	RequireAnswerBeforeNext *bool    `json:"requireAnswerBeforeNext,omitempty"`
	AllowQuestionReview     *bool    `json:"allowQuestionReview,omitempty"`
	ShowAnswers             *bool    `json:"showAnswers,omitempty"`
	ShowResultsReport       *bool    `json:"showResultsReport,omitempty"`
	ShowExplanations        *bool    `json:"showExplanations,omitempty"`
}

type DirectorAssessmentCreated struct {
	AssessmentID   string   `json:"assessmentId"`
	Title          string   `json:"title"`
	ClassID        string   `json:"classId"`
	ClassIDs       []string `json:"classIds,omitempty"`
	StudentIDs     []string `json:"studentIds,omitempty"`
	TargetScope    string   `json:"targetScope"`
	AssessmentKind string   `json:"assessmentKind,omitempty"`
}

// DirectorAssessmentDefinition is a restricted authoring snapshot for a
// school director. It never includes correct answers, student evidence, or
// answer explanations. Pinned versions preserve the original question set.
// Mutations/clone are deliberately not advertised until their commands exist.
type DirectorAssessmentDefinition struct {
	AssessmentID          string                          `json:"assessmentId"`
	Title                 string                          `json:"title"`
	PathID                string                          `json:"pathId"`
	SubjectID             string                          `json:"subjectId"`
	Version               int                             `json:"version"`
	IsPublished           bool                            `json:"isPublished"`
	TargetScope           string                          `json:"targetScope"`
	ClassIDs              []string                        `json:"classIds"`
	StudentIDs            []string                        `json:"studentIds"`
	QuestionIDs           []string                        `json:"questionIds"`
	QuestionVersions      []int                           `json:"questionVersions"`
	Settings              DirectorAssessmentSettings      `json:"settings"`
	AssessmentKind        string                          `json:"assessmentKind,omitempty"`
	NormalMode            string                          `json:"normalMode,omitempty"`
	PracticeFeedbackMode  string                          `json:"practiceFeedbackMode,omitempty"`
	MockCategory          *string                         `json:"mockCategory,omitempty"`
	MockTargetScore       *float64                        `json:"mockTargetScore,omitempty"`
	MockStrictSectionLock *bool                           `json:"mockStrictSectionLock,omitempty"`
	MockPresentationMode  *string                         `json:"mockPresentationMode,omitempty"`
	Sections              []DirectorAssessmentSectionView `json:"sections,omitempty"`
	CanManage             bool                            `json:"canManage"`
	CanClone              bool                            `json:"canClone"`
	CanEditContent        bool                            `json:"canEditContent"`
}

// School question picker never discloses answer keys or explanations.
type DirectorAssessmentQuestion struct {
	ID                     string                                    `json:"id"`
	QuestionCode           string                                    `json:"questionCode"`
	Text                   string                                    `json:"text"`
	Type                   string                                    `json:"type"`
	ImageURL               string                                    `json:"imageUrl"`
	ImageAlt               string                                    `json:"imageAlt"`
	CurrentVersion         int                                       `json:"currentVersion"`
	PathCode               string                                    `json:"pathCode"`
	ImageAssetID           string                                    `json:"imageAssetId"`
	OptionsEmbeddedInImage bool                                      `json:"optionsEmbeddedInImage"`
	LearnerPresentation    *questionpresentation.LearnerPresentation `json:"learnerPresentation,omitempty"`
}

type DirectorAssessmentQuestionPage struct {
	Items   []DirectorAssessmentQuestion `json:"items"`
	HasMore bool                         `json:"hasMore"`
}

// Minimal identity projection for securely selecting school assessment learners.
// Contact details and credentials must never be exposed by this endpoint.
type DirectorAssessmentCandidate struct {
	StudentID string `json:"studentId"`
	Name      string `json:"name"`
	ClassName string `json:"className,omitempty"`
}

type DirectorAssessmentStudentPage struct {
	Items   []DirectorAssessmentCandidate `json:"items"`
	Total   int                           `json:"total"`
	Page    int                           `json:"page"`
	Limit   int                           `json:"limit"`
	HasMore bool                          `json:"hasMore"`
}

// AssessmentReport is intentionally evidence-aware. No started-attempt or
// subject breakdown estimates may be substituted for unavailable results.
type DirectorAssessmentReport struct {
	Coverage struct {
		Complete        bool                               `json:"complete"`
		MissingEvidence []string                           `json:"missingEvidence"`
		Subjects        DirectorAssessmentEvidenceCoverage `json:"subjects"`
		Sections        DirectorAssessmentEvidenceCoverage `json:"sections"`
		Skills          DirectorAssessmentEvidenceCoverage `json:"skills"`
	} `json:"coverage"`
	Audience struct {
		Targeted int `json:"targeted"`
	} `json:"audience"`
	Participation struct {
		Completed    int  `json:"completed"`
		NotCompleted int  `json:"notCompleted"`
		Started      *int `json:"started"`
	} `json:"participation"`
	Scores struct {
		Average  *float64 `json:"average"`
		PassRate *float64 `json:"passRate"`
		Highest  *float64 `json:"highest"`
		Lowest   *float64 `json:"lowest"`
	} `json:"scores"`
	Subjects          []DirectorAssessmentMeasuredDimension `json:"subjects"`
	Sections          []DirectorAssessmentMeasuredDimension `json:"sections"`
	Skills            []DirectorAssessmentMeasuredDimension `json:"skills"`
	SubjectBreakdowns []DirectorAssessmentSubjectBreakdown  `json:"subjectBreakdowns"`
}

// Counts concern saved question outcomes, not estimates of mastery or an
// official standardized score. Section coverage counts applicable attempts.
type DirectorAssessmentEvidenceCoverage struct {
	Completed             int  `json:"completed"`
	WithEvidence          int  `json:"withEvidence"`
	Complete              bool `json:"complete"`
	QuestionsExpected     int  `json:"questionsExpected"`
	QuestionsWithEvidence int  `json:"questionsWithEvidence"`
}
type DirectorAssessmentMeasuredDimension struct {
	ID               string   `json:"id"`
	Name             string   `json:"name"`
	SubjectID        string   `json:"subjectId"`
	EvidenceAttempts int      `json:"evidenceAttempts"`
	TotalQuestions   int      `json:"totalQuestions"`
	Answered         int      `json:"answered"`
	CorrectAnswers   int      `json:"correctAnswers"`
	WrongAnswers     int      `json:"wrongAnswers"`
	Unanswered       int      `json:"unanswered"`
	Accuracy         *float64 `json:"accuracy"`
}
type DirectorAssessmentSubjectBreakdown struct {
	Subject  DirectorAssessmentMeasuredDimension   `json:"subject"`
	Sections []DirectorAssessmentMeasuredDimension `json:"sections"`
	Skills   []DirectorAssessmentMeasuredDimension `json:"skills"`
}

// DirectorAssessmentLearnerQuery mirrors the bounded legacy learner roster.
type DirectorAssessmentLearnerQuery struct {
	Page   int
	Limit  int
	Status string
	Search string
}

type DirectorAssessmentLearnerEvidence struct {
	ID            string  `json:"id"`
	Score         float64 `json:"score"`
	Passed        bool    `json:"passed"`
	Date          string  `json:"date"`
	AttemptNumber int     `json:"attemptNumber"`
}

type DirectorAssessmentLearner struct {
	StudentID string                             `json:"studentId"`
	Name      string                             `json:"name"`
	Result    *DirectorAssessmentLearnerEvidence `json:"result"`
}

type DirectorAssessmentLearnerPage struct {
	Learners   []DirectorAssessmentLearner `json:"learners"`
	Pagination struct {
		Page       int `json:"page"`
		Limit      int `json:"limit"`
		Total      int `json:"total"`
		TotalPages int `json:"totalPages"`
	} `json:"pagination"`
}

type DirectorAssessmentLearnerResult struct {
	Result struct {
		ID               string                              `json:"id"`
		StudentID        string                              `json:"studentId"`
		Score            float64                             `json:"score"`
		Passed           bool                                `json:"passed"`
		AttemptNumber    int                                 `json:"attemptNumber"`
		Date             string                              `json:"date"`
		TotalQuestions   int                                 `json:"totalQuestions"`
		CorrectAnswers   int                                 `json:"correctAnswers"`
		WrongAnswers     int                                 `json:"wrongAnswers"`
		Unanswered       int                                 `json:"unanswered"`
		TimeSpentSeconds int                                 `json:"timeSpentSeconds"`
		Sections         []DirectorAssessmentResultDimension `json:"sectionResults"`
		Skills           []DirectorAssessmentResultDimension `json:"skillsAnalysis"`
	} `json:"result"`
}

type DirectorAssessmentResultDimension struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	Score          float64 `json:"score"`
	TotalQuestions int     `json:"totalQuestions"`
	CorrectAnswers int     `json:"correctAnswers"`
	WrongAnswers   int     `json:"wrongAnswers"`
	Unanswered     int     `json:"unanswered"`
}
