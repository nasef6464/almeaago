package domain

import "time"

type ListQuery struct {
	Page                     int
	Limit                    int
	Search                   string
	PathID                   string
	SubjectID                string
	CollectionID             string
	MainSkillID              string
	SkillIDs                 []string
	Linked                   *bool
	Difficulty               string
	QuestionType             QuestionType
	ExamType                 string
	Source                   string
	Year                     *int
	WorkflowStatus           WorkflowStatus
	WithImage                *bool
	WithVideo                *bool
	WithExplanation          *bool
	OwnerSchoolID            string
	TeacherScopeUserID       string
	TeacherScopePrevalidated bool
	// TeacherPicker is the assessment-picker intent: approved questions only,
	// within the teacher exact path/subject author scope. TeacherPickerUserID
	// is set server-side from the actor, never from the request.
	TeacherPicker bool
	// AssessmentPickerSurface is a validated learner-facing catalog surface.
	// AssessmentPickerVisibleOnly is set only by the service for a bounded,
	// non-admin picker; neither grants collection administration.
	AssessmentPickerSurface     string
	AssessmentPickerVisibleOnly bool
	TeacherPickerUserID         string
	IncludeOptions              bool
	OptionViewerTeacherID       string
	OptionViewerMayReview       bool
}

type QuestionSummary struct {
	ID                     string
	QuestionCode           string
	CurrentVersion         int
	WorkflowStatus         WorkflowStatus
	OwnerType              OwnerType
	OwnerID                string
	PathID                 string
	SubjectID              string
	AssignedTeacherID      string
	AssignedReviewerID     string
	QuestionType           QuestionType
	Difficulty             string
	ExamType               string
	Source                 string
	SourceYear             *int
	HasImage               bool
	HasVideo               bool
	HasExplanation         bool
	Text                   string
	ImageURL               string
	ImageAssetID           string
	OptionsEmbeddedInImage bool
	LearnerPresentation    *LearnerPresentation
	Options                []Option // nil means not projected/authorized; empty slice is a valid empty list.
	MainSkillID            string
	SkillIDs               []string
	UpdatedAt              time.Time
}

type QuestionPage struct {
	Items   []QuestionSummary
	Page    int
	Limit   int
	HasMore bool
}

type CoverageQuery struct {
	ListQuery
	SkillPage  int
	SkillLimit int
}

type SkillCoverage struct {
	SkillID       string
	RelationType  RelationType
	QuestionCount int
}

type Coverage struct {
	QuestionsTotal       int
	Approved             int
	PendingReview        int
	PendingReviewInScope int
	Unlinked             int
	MainSkillCoverage    int
	SubSkillCoverage     int
	Skills               []SkillCoverage
	SkillPage            int
	SkillLimit           int
	SkillsHasMore        bool
}
