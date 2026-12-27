package application

import (
	"encoding/json"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type OptionInput struct {
	Text    string `json:"text"`
	AssetID string `json:"assetId"`
}

type SkillLinkInput struct {
	SkillID      string                `json:"skillId"`
	RelationType question.RelationType `json:"relationType"`
}

type VersionInput struct {
	PathID                 string                `json:"pathId"`
	SubjectID              string                `json:"subjectId"`
	QuestionType           question.QuestionType `json:"type"`
	TextContent            string                `json:"text"`
	ImageAssetID           string                `json:"imageAssetId"`
	ImageAlt               string                `json:"imageAlt"`
	OptionsEmbeddedInImage bool                  `json:"optionsEmbeddedInImage"`
	CorrectOptionIndex     *int                  `json:"correctOptionIndex"`
	Explanation            string                `json:"explanation"`
	Hint                   string                `json:"hint"`
	SolvingStrategy        string                `json:"solvingStrategy"`
	VideoURL               string                `json:"videoUrl"`
	SourceMeta             json.RawMessage       `json:"sourceMeta"`
	AIContext              json.RawMessage       `json:"aiContext"`
	VoiceExplanation       json.RawMessage       `json:"voiceExplanation"`
	Difficulty             string                `json:"difficulty"`
	ExamType               string                `json:"examType"`
	Source                 string                `json:"source"`
	SourceYear             *int                  `json:"year"`
	RevisionNote           string                `json:"revisionNote"`
	Options                []OptionInput         `json:"options"`
	SkillLinks             []SkillLinkInput      `json:"skillLinks"`
}

type CreateInput struct {
	CreationReservationID string             `json:"creationReservationId,omitempty"`
	QuestionCode          string             `json:"questionCode"`
	SectionID             string             `json:"sectionId,omitempty"`
	CollectionIDs         []string           `json:"collectionIds,omitempty"`
	OwnerType             question.OwnerType `json:"ownerType"`
	OwnerID               string             `json:"ownerId"`
	AssignedTeacherID     string             `json:"assignedTeacherId"`
	AssignedReviewerID    string             `json:"assignedReviewerId"`
	Version               VersionInput       `json:"version"`
}

type AssignmentInput struct {
	AssignedTeacherID  string `json:"assignedTeacherId"`
	AssignedReviewerID string `json:"assignedReviewerId"`
}

type WorkflowInput struct {
	ExpectedCurrentVersion int                     `json:"expectedCurrentVersion"`
	Status                 question.WorkflowStatus `json:"status"`
	ReviewerNotes          string                  `json:"reviewerNotes"`
}
