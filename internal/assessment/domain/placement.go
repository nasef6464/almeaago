package domain

import (
	"errors"
	"time"
)

var ErrCoursePlacementSchoolScope = errors.New("school assessment course placement is not supported")

type PlacementSlot string

const (
	PlacementTraining   PlacementSlot = "training"
	PlacementTests      PlacementSlot = "tests"
	PlacementFoundation PlacementSlot = "foundation"
	PlacementCourse     PlacementSlot = "course"
)

func ValidPlacementSlot(v PlacementSlot) bool {
	return v == PlacementTraining || v == PlacementTests || v == PlacementFoundation || v == PlacementCourse
}

type Placement struct {
	ID                string              `json:"id"`
	AssessmentID      string              `json:"assessmentId"`
	AssessmentVersion int                 `json:"assessmentVersion"`
	Slot              PlacementSlot       `json:"slot"`
	AccessType        PlacementAccessType `json:"accessType"`
	PathID            string              `json:"pathId"`
	SubjectID         string              `json:"subjectId"`
	CourseID          string              `json:"courseId"`
	LessonID          string              `json:"lessonId"`
	TopicID           string              `json:"topicId"`
	IsVisible         bool                `json:"isVisible"`
	SortOrder         int                 `json:"sortOrder"`
	CreatedAt         time.Time           `json:"createdAt"`
	UpdatedAt         time.Time           `json:"updatedAt"`
}

// CoursePlacementGuard is created only after application-level authorization;
// it is never accepted from JSON. Repository writes recheck both revisions under
// lock so an approved target cannot be changed between authorization and commit.
type CoursePlacementGuard struct {
	CourseID           string
	AssessmentID       string
	CourseRevision     int
	AssessmentRevision int
}

type PlacementWrite struct {
	ExpectedPublishedVersion int                   `json:"expectedPublishedVersion,omitempty"`
	CourseGuard              *CoursePlacementGuard `json:"-"`
	Slot                     PlacementSlot         `json:"slot"`
	AccessType               PlacementAccessType   `json:"accessType"`
	PathID                   string                `json:"pathId"`
	SubjectID                string                `json:"subjectId"`
	CourseID                 string                `json:"courseId"`
	LessonID                 string                `json:"lessonId"`
	TopicID                  string                `json:"topicId"`
	IsVisible                bool                  `json:"isVisible"`
	SortOrder                int                   `json:"sortOrder"`
}

type PlacementPatch struct {
	ExpectedUpdatedAt time.Time           `json:"expectedUpdatedAt"`
	AccessType        PlacementAccessType `json:"accessType"`
	IsVisible         bool                `json:"isVisible"`
	SortOrder         int                 `json:"sortOrder"`
}

// SubjectPlacementAccess contains the fields needed to update access from a subject card.
type SubjectPlacementAccess struct {
	ID                  string              `json:"id"`
	AccessType          PlacementAccessType `json:"accessType"`
	BaseAccessType      AccessType          `json:"baseAccessType"`
	EffectiveAccessType PlacementAccessType `json:"effectiveAccessType"`
	IsVisible           bool                `json:"isVisible"`
	SortOrder           int                 `json:"sortOrder"`
	UpdatedAt           time.Time           `json:"updatedAt"`
}

type PlacementPage struct {
	PublishedVersion *int        `json:"publishedVersion"`
	Items            []Placement `json:"items"`
	Page             int         `json:"page"`
	Limit            int         `json:"limit"`
	HasMore          bool        `json:"hasMore"`
}

type StaffPlacement struct {
	PlacementID       string              `json:"placementId"`
	AssessmentID      string              `json:"assessmentId"`
	AssessmentVersion int                 `json:"assessmentVersion"`
	Title             string              `json:"title"`
	WorkflowStatus    WorkflowStatus      `json:"workflowStatus"`
	IsPublished       bool                `json:"isPublished"`
	AssessmentVisible bool                `json:"assessmentVisible"`
	IsVisible         bool                `json:"isVisible"`
	AccessType        PlacementAccessType `json:"accessType"`
	Slot              PlacementSlot       `json:"slot"`
	PathID            string              `json:"pathId"`
	SubjectID         string              `json:"subjectId"`
	TopicID           string              `json:"topicId"`
	SortOrder         int                 `json:"sortOrder"`
	UpdatedAt         time.Time           `json:"updatedAt"`
}

type StaffPlacementPage struct {
	Items   []StaffPlacement `json:"items"`
	Page    int              `json:"page"`
	Limit   int              `json:"limit"`
	HasMore bool             `json:"hasMore"`
}

type StaffPlacementQuery struct {
	Slot           PlacementSlot
	TopicID        string
	IsAdmin        bool
	ActorUserID    string
	IncludeTeacher bool
	IncludeSchool  bool
	Page           int
	Limit          int
}

type LearnerPlacementQuery struct {
	AssessmentKind Kind
	CollectionID   string
	Page           int
	Limit          int
	Slot           PlacementSlot
	PathID         string
	SubjectID      string
	CourseID       string
	LessonID       string
	TopicID        string
}

type LearnerPlacement struct {
	Banks             []CollectionLabel   `json:"banks,omitempty"`
	PlacementID       string              `json:"placementId"`
	AssessmentID      string              `json:"assessmentId"`
	AssessmentVersion int                 `json:"assessmentVersion"`
	AssessmentKind    Kind                `json:"assessmentKind"`
	NormalMode        NormalMode          `json:"normalMode,omitempty"`
	Title             string              `json:"title"`
	Slot              PlacementSlot       `json:"slot"`
	PathID            string              `json:"pathId"`
	SubjectID         string              `json:"subjectId"`
	CourseID          string              `json:"courseId"`
	LessonID          string              `json:"lessonId"`
	TopicID           string              `json:"topicId"`
	SortOrder         int                 `json:"sortOrder"`
	AttemptCount      int                 `json:"attemptCount"`
	MaxAttempts       int                 `json:"maxAttempts"`
	AccessType        PlacementAccessType `json:"accessType"`
	BaseAccessType    AccessType          `json:"baseAccessType"`
	AccessAllowed     bool                `json:"accessAllowed"`
	AccessReason      string              `json:"accessReason"`
	CanStart          bool                `json:"canStart"`
}

type LearnerPlacementPage struct {
	Items   []LearnerPlacement `json:"items"`
	Page    int                `json:"page"`
	Limit   int                `json:"limit"`
	HasMore bool               `json:"hasMore"`
}

// PlacementProgress counts visible published cards, not distinct assessments.
type PlacementProgress struct {
	Total     int `json:"total"`
	Completed int `json:"completed"`
}
