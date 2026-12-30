package application

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type CheckpointBankReader interface {
	ResolvePlatformCheckpointQuestion(context.Context, identity.User, string, string, string) (question.ClassroomQuestion, error)
}

func (s *Service) WithCheckpointBank(reader CheckpointBankReader) *Service {
	s.checkpointBank = reader
	return s
}

type checkpointPinInput struct {
	ID                    string          `json:"id"`
	SourceQuestionID      string          `json:"sourceQuestionId,omitempty"`
	SourceQuestionVersion int             `json:"sourceQuestionVersion,omitempty"`
	Timestamp             *int            `json:"timestamp"`
	RewatchTimestamp      *int            `json:"rewatchTimestamp"`
	ActionOnFail          string          `json:"actionOnFail"`
	MustPass              *bool           `json:"mustPass"`
	InlineQuestion        json.RawMessage `json:"inlineQuestion"`
}

func (s *Service) resolveCheckpointBankPins(ctx context.Context, actor identity.User, current content.Lesson, write content.LessonWrite) (content.LessonWrite, error) {
	if current.LessonType == content.LessonVideo && current.PathID == write.PathID && current.SubjectID == write.SubjectID && !interactiveVideoQuestionsChanged(current.ContentText, write.ContentText) && !strings.Contains(write.ContentText, "sourceQuestionId") {
		return write, nil
	}
	raw := interactiveVideoQuestionData(write.ContentText)
	if len(raw) == 0 {
		return write, nil
	}
	var rows []checkpointPinInput
	if json.Unmarshal(raw, &rows) != nil || len(rows) > 100 {
		return write, ErrInvalidInput
	}
	if len(rows) == 0 {
		return write, nil
	}

	var oldRows []checkpointPinInput
	if current.LessonType == content.LessonVideo && current.PathID == write.PathID && current.SubjectID == write.SubjectID {
		_ = json.Unmarshal(interactiveVideoQuestionData(current.ContentText), &oldRows)
	}
	old := make(map[string]checkpointPinInput, len(oldRows))
	for _, row := range oldRows {
		old[row.ID] = row
	}
	pins := make(map[string]content.LessonCheckpointPin, len(current.CheckpointPins))
	for _, pin := range current.CheckpointPins {
		pins[pin.CheckpointID] = pin
	}
	seen := make(map[string]struct{}, len(rows))
	changed := false
	for i := range rows {
		row := &rows[i]
		if strings.TrimSpace(row.ID) == "" || strings.TrimSpace(row.ID) != row.ID {
			return write, ErrInvalidInput
		}
		if _, ok := seen[row.ID]; ok {
			return write, ErrInvalidInput
		}
		seen[row.ID] = struct{}{}
		prev, exists := old[row.ID]
		if exists && prev.SourceQuestionID == "" && row.SourceQuestionID == "" {
			// A historic inline definition cannot be silently assigned a bank
			// version. Preserve exactly its authored payload; only placement
			// metadata may be edited without a new source reference.
			var before, after any
			if json.Unmarshal(prev.InlineQuestion, &before) != nil || json.Unmarshal(row.InlineQuestion, &after) != nil || !reflect.DeepEqual(before, after) {
				return write, ErrInvalidInput
			}
			if row.SourceQuestionVersion != 0 {
				return write, ErrInvalidInput
			}
			continue
		}
		if row.SourceQuestionID == "" {
			return write, ErrInvalidInput
		}
		if exists && prev.SourceQuestionID == row.SourceQuestionID && prev.SourceQuestionVersion > 0 {
			pin, verified := pins[row.ID]
			if !verified || pin.QuestionID != prev.SourceQuestionID || pin.QuestionVersion != prev.SourceQuestionVersion {
				return write, ErrInvalidInput
			}
			// Existing immutable pin remains the source even if a new bank
			// revision was published after this lesson was authored.
			row.SourceQuestionVersion = prev.SourceQuestionVersion
			row.InlineQuestion = prev.InlineQuestion
			changed = true
			continue
		}
		if row.SourceQuestionVersion < 1 {
			return write, ErrInvalidInput
		}
		if s.checkpointBank == nil {
			return write, content.ErrConflict
		}
		resolved, err := s.checkpointBank.ResolvePlatformCheckpointQuestion(ctx, actor, write.PathID, write.SubjectID, row.SourceQuestionID)
		if err != nil {
			return write, ErrInvalidInput
		}
		if resolved.ID != row.SourceQuestionID || resolved.Version < 1 || resolved.CorrectOptionIndex == nil {
			return write, ErrInvalidInput
		}
		if row.SourceQuestionVersion != resolved.Version {
			return write, content.ErrVersionConflict
		}
		canonical := checkpoints.Question{PathCode: resolved.PathCode, Text: resolved.TextContent, Passage: resolved.Passage, ImageAssetID: resolved.ImageAssetID, ImageAlt: resolved.ImageAlt, OptionsEmbeddedInImage: resolved.OptionsEmbeddedInImage, CorrectOptionIndex: resolved.CorrectOptionIndex}
		if resolved.LearnerPresentation != nil {
			p := checkpoints.Presentation(*resolved.LearnerPresentation)
			canonical.LearnerPresentation = &p
		}
		for i, opt := range resolved.Options {
			if opt.Index != i {
				return write, ErrInvalidInput
			}
			canonical.Options = append(canonical.Options, opt.Text)
			canonical.OptionAssetIDs = append(canonical.OptionAssetIDs, opt.AssetID)
		}
		row.SourceQuestionVersion = resolved.Version
		row.InlineQuestion, err = json.Marshal(canonical)
		if err != nil {
			return write, err
		}
		changed = true
	}
	if !changed {
		return write, nil
	}
	var doc map[string]json.RawMessage
	if json.Unmarshal([]byte(write.ContentText), &doc) != nil {
		return write, ErrInvalidInput
	}
	encoded, err := json.Marshal(rows)
	if err != nil {
		return write, err
	}
	doc["interactiveQuestions"] = encoded
	merged, err := json.Marshal(doc)
	if err != nil {
		return write, err
	}
	write.ContentText = string(merged)
	if len(write.ContentText) > 50000 {
		return write, ErrInvalidInput
	}
	return write, nil
}
