package domain

import "time"

// SubmissionEvidence is the assessment snapshot consumed by learning.
type SubmissionEvidence struct {
	// SourceKind is empty for historical prepared assessments; "self" means
	// the question/skill snapshot belongs to a self-quiz attempt.
	SourceKind        string
	EvidenceType      string
	StudentID         string
	AttemptID         string
	AssessmentID      string
	AssessmentVersion int
	PathID            string
	SubjectID         string
	OccurredAt        time.Time
	Questions         []QuestionEvidence
}

type QuestionEvidence struct {
	QuestionID      string
	QuestionVersion int
	PathID          string
	SubjectID       string
	Answered        bool
	Correct         bool
	SkillIDs        []string
}
