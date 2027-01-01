package application

import (
	"encoding/json"
	"fmt"
	"strings"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

const RevisionNoteMaxBytes = 1000
const OptionMaxBytes = 20000

var ErrOptionTooLong = fmt.Errorf("%w: option exceeds UTF-8 byte limit", ErrInvalidInput)

var ErrRevisionNoteTooLong = fmt.Errorf("%w: revisionNote exceeds UTF-8 byte limit", ErrInvalidInput)

func normalizeVersion(input VersionInput) (question.VersionCommand, error) {
	input.TextContent = sanitizeQuestionRichText(input.TextContent)
	input.Explanation = sanitizeQuestionRichText(input.Explanation)
	input.Hint = sanitizeQuestionRichText(input.Hint)
	input.SolvingStrategy = sanitizeQuestionRichText(input.SolvingStrategy)
	input.SourceMeta = sanitizeSourceMetaPassage(input.SourceMeta)
	input.PathID = strings.TrimSpace(input.PathID)
	input.SubjectID = strings.TrimSpace(input.SubjectID)
	input.TextContent = strings.TrimSpace(input.TextContent)
	input.ImageAssetID = strings.TrimSpace(input.ImageAssetID)
	input.ImageAlt = strings.TrimSpace(input.ImageAlt)
	input.Explanation = strings.TrimSpace(input.Explanation)
	input.Hint = strings.TrimSpace(input.Hint)
	input.SolvingStrategy = strings.TrimSpace(input.SolvingStrategy)
	input.VideoURL = strings.TrimSpace(input.VideoURL)
	input.Difficulty = strings.TrimSpace(input.Difficulty)
	switch canonical := strings.ToLower(input.Difficulty); canonical {
	case "easy", "medium", "hard":
		input.Difficulty = canonical
	}
	input.ExamType = strings.TrimSpace(input.ExamType)
	input.Source = strings.TrimSpace(input.Source)
	input.RevisionNote = strings.TrimSpace(input.RevisionNote)

	if !validUUID(input.PathID) || !validUUID(input.SubjectID) || !question.ValidQuestionType(input.QuestionType) || (input.TextContent == "" && input.ImageAssetID == "") {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if len(input.TextContent) > 20000 || len(input.Explanation) > 30000 || len(input.Hint) > 10000 || len(input.SolvingStrategy) > 20000 || len(input.ImageAlt) > 1000 {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if len(input.RevisionNote) > RevisionNoteMaxBytes {
		return question.VersionCommand{}, ErrRevisionNoteTooLong
	}
	if input.SourceYear != nil && (*input.SourceYear < 1900 || *input.SourceYear > 2200) {
		return question.VersionCommand{}, ErrInvalidInput
	}

	presentation, err := question.ParseLearnerPresentation(input.SourceMeta)
	if err != nil {
		return question.VersionCommand{}, ErrInvalidInput
	}
	labelOnly := presentation != nil && presentation.ShowOptionLabels != nil && *presentation.ShowOptionLabels && presentation.ShowOptionText != nil && !*presentation.ShowOptionText
	options := make([]question.Option, 0, len(input.Options))
	for i, item := range input.Options {
		text := sanitizeQuestionRichText(item.Text)
		if len(text) > OptionMaxBytes {
			return question.VersionCommand{}, ErrOptionTooLong
		}
		assetID := strings.TrimSpace(item.AssetID)
		if text == "" && assetID == "" && !input.OptionsEmbeddedInImage && !labelOnly {
			return question.VersionCommand{}, ErrInvalidInput
		}
		options = append(options, question.Option{Index: i, Text: text, AssetID: assetID})
	}
	if len(options) > 12 {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if input.QuestionType == question.QuestionEssay && input.CorrectOptionIndex != nil {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if input.CorrectOptionIndex != nil && (*input.CorrectOptionIndex < 0 || *input.CorrectOptionIndex >= len(options)) && !input.OptionsEmbeddedInImage {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if (input.QuestionType == question.QuestionMCQ || input.QuestionType == question.QuestionTrueFalse) && !input.OptionsEmbeddedInImage && len(options) < 2 {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if input.OptionsEmbeddedInImage {
		// Older import clients supply only AI context for the text already in
		// the image. Materialize choice positions without exposing that text;
		// answer validation and attempts both require question_options rows.
		if len(options) == 0 {
			count := embeddedOptionTextCount(input.AIContext)
			if count < 2 || count > 12 {
				return question.VersionCommand{}, ErrInvalidInput
			}
			for i := 0; i < count; i++ {
				options = append(options, question.Option{Index: i})
			}
		}
		if input.ImageAssetID == "" || (len(options) < 2 && !hasEmbeddedOptionTexts(input.AIContext)) {
			return question.VersionCommand{}, ErrInvalidInput
		}
		if len(options) > 0 && (len(options) < 2 || (input.CorrectOptionIndex != nil && (*input.CorrectOptionIndex < 0 || *input.CorrectOptionIndex >= len(options)))) {
			return question.VersionCommand{}, ErrInvalidInput
		}
	}

	// Validate binary arity after materializing legacy image-option positions.
	// Drafts may still omit the answer key, but cannot contain extra choices.
	if input.QuestionType == question.QuestionTrueFalse {
		if len(options) != 2 {
			return question.VersionCommand{}, ErrInvalidInput
		}
		if input.OptionsEmbeddedInImage && embeddedOptionTextCount(input.AIContext) > 2 {
			return question.VersionCommand{}, ErrInvalidInput
		}
	}

	// Duplicate visible choices are a warning, not a rejection: source books
	// legitimately print two equal choices (owner rule "as in the book").
	// Authoring/import surfaces warn by name; content is never rewritten.
	_ = hasDuplicateVisibleChoices(input.QuestionType, input.OptionsEmbeddedInImage, presentation, options)

	links := make([]question.SkillLink, 0, len(input.SkillLinks))
	seen := make(map[string]struct{}, len(input.SkillLinks))
	mainCount := 0
	for _, link := range input.SkillLinks {
		id := strings.TrimSpace(link.SkillID)
		if !validUUID(id) || (link.RelationType != question.RelationMain && link.RelationType != question.RelationSub && link.RelationType != question.RelationSecondary) {
			return question.VersionCommand{}, ErrInvalidInput
		}
		if _, exists := seen[id]; exists {
			return question.VersionCommand{}, ErrInvalidInput
		}
		seen[id] = struct{}{}
		if link.RelationType == question.RelationMain {
			mainCount++
		}
		links = append(links, question.SkillLink{SkillID: id, RelationType: link.RelationType})
	}
	if mainCount != 1 {
		return question.VersionCommand{}, ErrInvalidInput
	}

	for _, raw := range []json.RawMessage{input.SourceMeta, input.AIContext, input.VoiceExplanation} {
		if len(raw) > 0 && !json.Valid(raw) {
			return question.VersionCommand{}, ErrInvalidInput
		}
	}
	if presentation != nil && presentation.ShowOptionLabels != nil && !*presentation.ShowOptionLabels {
		showText := !input.OptionsEmbeddedInImage
		if presentation.ShowOptionText != nil {
			showText = *presentation.ShowOptionText
		}
		if len(options) == 0 {
			return question.VersionCommand{}, ErrInvalidInput
		}
		for _, option := range options {
			if !(showText && option.Text != "") && (input.OptionsEmbeddedInImage || option.AssetID == "") {
				return question.VersionCommand{}, ErrInvalidInput
			}
		}
	}

	return question.VersionCommand{
		PathID: input.PathID, SubjectID: input.SubjectID, QuestionType: input.QuestionType,
		TextContent: input.TextContent, ImageAssetID: input.ImageAssetID, ImageAlt: input.ImageAlt,
		OptionsEmbeddedInImage: input.OptionsEmbeddedInImage, CorrectOptionIndex: input.CorrectOptionIndex,
		Explanation: input.Explanation, Hint: input.Hint, SolvingStrategy: input.SolvingStrategy, VideoURL: input.VideoURL,
		SourceMeta: normalizeJSON(input.SourceMeta), AIContext: normalizeJSON(input.AIContext), VoiceExplanation: normalizeJSON(input.VoiceExplanation),
		Difficulty: input.Difficulty, ExamType: input.ExamType, Source: input.Source, SourceYear: input.SourceYear,
		RevisionNote: input.RevisionNote, Options: options, SkillLinks: links,
	}, nil
}

func hasEmbeddedOptionTexts(raw json.RawMessage) bool { return embeddedOptionTextCount(raw) >= 2 }

func embeddedOptionTextCount(raw json.RawMessage) int {
	if len(raw) == 0 {
		return 0
	}
	var value struct {
		OptionTexts []string `json:"optionTexts"`
	}
	if json.Unmarshal(raw, &value) != nil {
		return 0
	}
	for _, item := range value.OptionTexts {
		if strings.TrimSpace(item) == "" {
			return 0
		}
	}
	return len(value.OptionTexts)
}

func validateVersionAssetUUIDs(version question.VersionCommand) error {
	if version.ImageAssetID != "" && !validUUID(version.ImageAssetID) {
		return ErrInvalidInput
	}
	for _, option := range version.Options {
		if option.AssetID != "" && !validUUID(option.AssetID) {
			return ErrInvalidInput
		}
	}
	return nil
}

func normalizeJSON(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return json.RawMessage(`{}`)
	}
	return raw
}

// Compare visible text and asset identity, not the underlying image bytes.
// Embedded options are part of the stem. Label-only choices have no content key.
func hasDuplicateVisibleChoices(kind question.QuestionType, embedded bool, presentation *question.LearnerPresentation, options []question.Option) bool {
	if (kind != question.QuestionMCQ && kind != question.QuestionTrueFalse) || embedded {
		return false
	}
	showText := presentation == nil || presentation.ShowOptionText == nil || *presentation.ShowOptionText
	type key struct{ text, asset string }
	seen := make(map[key]struct{}, len(options))
	for _, opt := range options {
		k := key{asset: strings.ToLower(strings.TrimSpace(opt.AssetID))}
		if showText {
			k.text = strings.TrimSpace(opt.Text)
		}
		if k == (key{}) {
			continue
		}
		if _, ok := seen[k]; ok {
			return true
		}
		seen[k] = struct{}{}
	}
	return false
}
