package domain

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"
)

var (
	ErrNotFound                 = errors.New("assessment not found")
	ErrInvalidInput             = errors.New("invalid assessment input")
	ErrConflict                 = errors.New("assessment conflict")
	ErrUnscorableQuestion       = errors.New("يحتوي الاختبار على سؤال غير قابل للتصحيح الآلي؛ أزل السؤال أو أضف إجابة صحيحة قبل النشر")
	ErrVersionConflict          = errors.New("assessment revision conflict")
	ErrAttemptExpired           = errors.New("assessment attempt expired")
	ErrAttemptSelectionRequired = errors.New("multiple in-progress attempts require explicit selection")
	ErrAttemptSubmitted         = errors.New("assessment attempt submitted")
	ErrAttemptRevisionChanged   = fmt.Errorf("assessment attempt revision changed: %w", ErrConflict)
	ErrAttemptBudgetExhausted   = fmt.Errorf("assessment attempt budget exhausted: %w", ErrConflict)
	ErrResultUnavailable        = errors.New("assessment result unavailable")
	ErrInvalidAnswer            = errors.New("invalid assessment answer")
	ErrHasDependencies          = errors.New("assessment is referenced by active attempts, assignments, or placements")
)

type WorkflowStatus string

const (
	WorkflowDraft         WorkflowStatus = "draft"
	WorkflowPendingReview WorkflowStatus = "pending_review"
	WorkflowApproved      WorkflowStatus = "approved"
	WorkflowRejected      WorkflowStatus = "rejected"
	WorkflowArchived      WorkflowStatus = "archived"
)

func ValidWorkflowStatus(v WorkflowStatus) bool {
	switch v {
	case WorkflowDraft, WorkflowPendingReview, WorkflowApproved, WorkflowRejected, WorkflowArchived:
		return true
	}
	return false
}

type OwnerType string

const (
	OwnerPlatform OwnerType = "platform"
	OwnerTeacher  OwnerType = "teacher"
	OwnerSchool   OwnerType = "school"
)

func ValidOwnerType(v OwnerType) bool {
	return v == OwnerPlatform || v == OwnerTeacher || v == OwnerSchool
}

type Kind string

const (
	KindNormal Kind = "normal"
	KindMock   Kind = "mock"
)

type NormalMode string

const (
	ModePractice NormalMode = "practice"
	ModeExam     NormalMode = "exam"
)

type PracticeFeedbackMode string

const (
	PracticeFeedbackAfterSubmission PracticeFeedbackMode = "after_submission"
	PracticeFeedbackAfterAnswer     PracticeFeedbackMode = "after_answer"
)

type Assessment struct {
	SchoolDraftSchoolID string              `json:"schoolDraftSchoolId,omitempty"`
	ID                  string              `json:"id"`
	Code                string              `json:"code"`
	OwnerType           OwnerType           `json:"ownerType"`
	OwnerUserID         string              `json:"ownerUserId"`
	OwnerSchoolID       string              `json:"ownerSchoolId"`
	AssignedTeacherID   string              `json:"assignedTeacherId"`
	WorkflowStatus      WorkflowStatus      `json:"workflowStatus"`
	ReviewerNotes       string              `json:"reviewerNotes"`
	CurrentVersion      int                 `json:"currentVersion"`
	PublishedVersion    *int                `json:"publishedVersion"`
	IsPublished         bool                `json:"isPublished"`
	IsVisible           bool                `json:"isVisible"`
	Revision            int                 `json:"revision"`
	CreatedAt           time.Time           `json:"createdAt"`
	UpdatedAt           time.Time           `json:"updatedAt"`
	Version             Version             `json:"version"`
	Sections            []Section           `json:"sections"`
	Questions           []QuestionPlacement `json:"questions"`
	// CreatedBy is the author who created the assessment. It stays out of
	// API payloads; the application layer uses it to notify the author.
	CreatedBy string `json:"-"`
}

type Version struct {
	Version                 int                  `json:"version"`
	AccessType              AccessType           `json:"accessType"`
	Title                   string               `json:"title"`
	Description             string               `json:"description"`
	PathID                  string               `json:"pathId"`
	SubjectID               string               `json:"subjectId"`
	Kind                    Kind                 `json:"kind"`
	NormalMode              NormalMode           `json:"normalMode"`
	PracticeFeedbackMode    PracticeFeedbackMode `json:"practiceFeedbackMode"`
	ShowExplanations        bool                 `json:"showExplanations"`
	ShowAnswers             bool                 `json:"showAnswers"`
	ShowResultsReport       bool                 `json:"showResultsReport"`
	ReturnToSourceOnFinish  bool                 `json:"returnToSourceOnFinish"`
	MaxAttempts             int                  `json:"maxAttempts"`
	PassingScore            float64              `json:"passingScore"`
	TimeLimitSeconds        *int                 `json:"timeLimitSeconds"`
	RandomizeQuestions      bool                 `json:"randomizeQuestions"`
	RandomizeOptions        bool                 `json:"randomizeOptions"`
	ShowProgressBar         bool                 `json:"showProgressBar"`
	RequireAnswerBeforeNext bool                 `json:"requireAnswerBeforeNext"`
	AllowQuestionReview     bool                 `json:"allowQuestionReview"`
	OptionLayout            string               `json:"optionLayout"`
	MockCategory            string               `json:"mockCategory"`
	MockTargetScore         *float64             `json:"mockTargetScore"`
	MockStrictSectionLock   *bool                `json:"mockStrictSectionLock"`
	MockPresentationMode    string               `json:"mockPresentationMode"`
	Presentation            json.RawMessage      `json:"presentation"`
	RevisionNote            string               `json:"revisionNote"`
}

type Section struct {
	ID               string `json:"id"`
	Title            string `json:"title"`
	SubjectID        string `json:"subjectId"`
	SortOrder        int    `json:"sortOrder"`
	TimeLimitSeconds *int   `json:"timeLimitSeconds"`
	Domain           string `json:"domain"`
	StrictLock       bool   `json:"strictLock"`
}

type QuestionPlacement struct {
	QuestionID      string  `json:"questionId"`
	QuestionVersion int     `json:"questionVersion"`
	SectionID       string  `json:"sectionId"`
	SortOrder       int     `json:"sortOrder"`
	Points          float64 `json:"points"`
}

type PublicationClass struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Write struct {
	// ReferenceTeacherID is an internal additional reference authority for an assigned editor.
	ReferenceTeacherID  string              `json:"-"`
	SchoolDraftSchoolID string              `json:"schoolDraftSchoolId,omitempty"`
	Code                string              `json:"code"`
	OwnerType           OwnerType           `json:"ownerType"`
	OwnerUserID         string              `json:"ownerUserId"`
	OwnerSchoolID       string              `json:"ownerSchoolId"`
	AssignedTeacherID   string              `json:"assignedTeacherId"`
	IsVisible           bool                `json:"isVisible"`
	Version             Version             `json:"version"`
	Sections            []Section           `json:"sections"`
	Questions           []QuestionPlacement `json:"questions"`
}

type ListQuery struct {
	ClassID               string
	SupervisorScopeUserID string
	MockCategory          string
	Kind                  Kind
	Page                  int
	Limit                 int
	PathID                string
	SubjectID             string
	NormalMode            NormalMode
	WorkflowStatus        WorkflowStatus
	Search                string
	OwnerSchoolID         string
	TeacherScopeUserID    string
	OwnedByMe             bool
}

type Summary struct {
	MockCategory        string         `json:"mockCategory,omitempty"`
	AccessType          AccessType     `json:"accessType"`
	SchoolDraftSchoolID string         `json:"schoolDraftSchoolId,omitempty"`
	ID                  string         `json:"id"`
	Code                string         `json:"code"`
	Title               string         `json:"title"`
	PathID              string         `json:"pathId"`
	SubjectID           string         `json:"subjectId"`
	Kind                Kind           `json:"kind"`
	NormalMode          NormalMode     `json:"normalMode,omitempty"`
	WorkflowStatus      WorkflowStatus `json:"workflowStatus"`
	OwnerType           OwnerType      `json:"ownerType"`
	Revision            int            `json:"revision"`
	CurrentVersion      int            `json:"currentVersion"`
	IsPublished         bool           `json:"isPublished"`
	IsVisible           bool           `json:"isVisible"`
	PlacementCount      int            `json:"placementCount"`
	// Card fields, populated by List from the current version and its
	// active assignments so list cards agree with the preview. Always
	// serialized: zero questions and no targeted class are real values.
	QuestionCount    int                     `json:"questionCount"`
	TimeLimitSeconds *int                    `json:"timeLimitSeconds"`
	TargetClassNames []string                `json:"targetClassNames"`
	UpdatedAt        time.Time               `json:"updatedAt"`
	SubjectPlacement *SubjectPlacementAccess `json:"subjectPlacement,omitempty"`
}

// MarshalJSON keeps TargetClassNames an empty list (never null) so clients
// can distinguish "not targeted to a class" without null handling.
func (s Summary) MarshalJSON() ([]byte, error) {
	type summaryAlias Summary
	normalized := summaryAlias(s)
	if normalized.TargetClassNames == nil {
		normalized.TargetClassNames = []string{}
	}
	return json.Marshal(normalized)
}

type Page struct {
	Items     []Summary `json:"items"`
	Page      int       `json:"page"`
	Limit     int       `json:"limit"`
	HasMore   bool      `json:"hasMore"`
	OwnedByMe bool      `json:"ownedByMe,omitempty"`
}

// IsSubjectScopedSpecializedMock distinguishes material-bound mocks from
// full-path simulations. It does not grant access or select a placement.
func IsSubjectScopedSpecializedMock(kind Kind, category, subjectID string) bool {
	return kind == KindMock && category == "specialized" && subjectID != ""
}
