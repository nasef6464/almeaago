package application

import (
	"bytes"
	"encoding/json"
	"net/url"
	"reflect"
	"strings"
)

// Legacy video descriptions can be plain text. Only inspect the dedicated
// interactive-question collection; don't reinterpret arbitrary lesson prose.
func interactiveVideoQuestionData(body string) json.RawMessage {
	var document map[string]json.RawMessage
	if json.Unmarshal([]byte(body), &document) != nil {
		return nil
	}
	return document["interactiveQuestions"]
}

func interactiveVideoQuestionsChanged(before, after string) bool {
	normalized := func(body string) any {
		var questions any
		_ = json.Unmarshal(interactiveVideoQuestionData(body), &questions)
		if list, ok := questions.([]any); ok && len(list) == 0 {
			return nil
		}
		return questions
	}
	return !reflect.DeepEqual(normalized(before), normalized(after))
}

type interactiveVideoCheckpoint struct {
	ID               string `json:"id"`
	Timestamp        *int   `json:"timestamp"`
	RewatchTimestamp *int   `json:"rewatchTimestamp"`
	ActionOnFail     string `json:"actionOnFail"`
	MustPass         *bool  `json:"mustPass"`
	InlineQuestion   struct {
		Text               string    `json:"text"`
		Options            []*string `json:"options"`
		CorrectOptionIndex *int      `json:"correctOptionIndex"`
		ImageURL           string    `json:"imageUrl"`
		ImageAssetID       string    `json:"imageAssetId"`
		OptionAssetIDs     []string  `json:"optionAssetIds"`
	} `json:"inlineQuestion"`
}

// Reject iframe sources for checkpoints even when a URL is mislabeled in
// videoSource. The current learner player never emits timeline events for
// Vimeo or Drive iframes. Other media use the existing player resolution
// contract; an uploaded draft can still be saved before its asset is linked.
func interactiveVideoIframe(link string) bool {
	link = strings.Trim(strings.TrimSpace(link), "'\"")
	parsed, err := url.Parse(link)
	if err != nil {
		return false
	}
	host := strings.ToLower(parsed.Hostname())
	return strings.Contains(host, "vimeo.com") || host == "drive.google.com"
}

func validateInteractiveVideo(body, source, link string, duration int) error {
	raw := interactiveVideoQuestionData(body)
	if len(raw) == 0 || bytes.Equal(bytes.TrimSpace(raw), []byte("null")) {
		return nil
	}
	var questions []interactiveVideoCheckpoint
	if err := json.Unmarshal(raw, &questions); err != nil || len(questions) > 100 {
		return ErrInvalidInput
	}
	if len(questions) == 0 {
		return nil
	}
	if source != "upload" && interactiveVideoIframe(link) {
		return ErrInvalidInput
	}
	ids := make(map[string]struct{}, len(questions))
	for _, question := range questions {
		id := strings.TrimSpace(question.ID)
		if id == "" || id != question.ID || question.Timestamp == nil ||
			*question.Timestamp < 0 || *question.Timestamp > 86400 ||
			(duration > 0 && *question.Timestamp >= duration) || question.MustPass == nil {
			return ErrInvalidInput
		}
		if _, exists := ids[id]; exists {
			return ErrInvalidInput
		}
		ids[id] = struct{}{}
		if question.ActionOnFail != "continue" && question.ActionOnFail != "rewatch" {
			return ErrInvalidInput
		}
		if question.ActionOnFail == "rewatch" && question.RewatchTimestamp == nil {
			return ErrInvalidInput
		}
		if question.RewatchTimestamp != nil && (*question.RewatchTimestamp < 0 || *question.RewatchTimestamp > *question.Timestamp) {
			return ErrInvalidInput
		}
		inline := question.InlineQuestion
		hasImage := strings.TrimSpace(inline.ImageURL) != "" || strings.TrimSpace(inline.ImageAssetID) != ""
		if (strings.TrimSpace(inline.Text) == "" && !hasImage) || len(inline.Options) < 2 ||
			inline.CorrectOptionIndex == nil || *inline.CorrectOptionIndex < 0 || *inline.CorrectOptionIndex >= len(inline.Options) {
			return ErrInvalidInput
		}
		for i, option := range inline.Options {
			// Image-embedded choices can intentionally have empty text; the
			// learner player renders their separate option labels.
			if option == nil || (!hasImage && strings.TrimSpace(*option) == "" && (i >= len(inline.OptionAssetIDs) || strings.TrimSpace(inline.OptionAssetIDs[i]) == "")) {
				return ErrInvalidInput
			}
		}
	}
	return nil
}
