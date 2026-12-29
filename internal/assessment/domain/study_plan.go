package domain

import "time"

type StudyPlanResource struct {
	PlacementID        string
	AssessmentID       string
	AssessmentVersion  int
	AssessmentKind     Kind
	BaseAccessType     AccessType
	PlacementAccess    PlacementAccessType
	SubjectID          string
	Title              string
	Slot               PlacementSlot
	CourseID           string
	DurationMinutes    int
	SortOrder          int
	Completed          bool
	CanStart           bool
	TimeLimitSeconds   int       // Preview-only verified configured duration; zero means unknown.
	PlacementUpdatedAt time.Time // Preview-only source revision.
}
