// Package checkpoints shares the immutable authored definition between content
// grading and learning completion. The fingerprint never leaves the server.
package checkpoints

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
)

var ErrDefinition = errors.New("invalid interactive checkpoint definition")

type Question struct {
	PathCode               string        `json:"pathCode,omitempty"`
	Text                   string        `json:"text"`
	Options                []string      `json:"options"`
	Passage                string        `json:"passage,omitempty"`
	ImageURL               string        `json:"imageUrl,omitempty"`
	ImageAssetID           string        `json:"imageAssetId,omitempty"`
	ImageAlt               string        `json:"imageAlt,omitempty"`
	OptionsEmbeddedInImage bool          `json:"optionsEmbeddedInImage,omitempty"`
	OptionAssetIDs         []string      `json:"optionAssetIds,omitempty"`
	LearnerPresentation    *Presentation `json:"learnerPresentation,omitempty"`
	CorrectOptionIndex     *int          `json:"correctOptionIndex,omitempty"`
}

type Presentation struct {
	QuestionNumber     string   `json:"questionNumber,omitempty"`
	ShowQuestionNumber *bool    `json:"showQuestionNumber,omitempty"`
	ShowOptionLabels   *bool    `json:"showOptionLabels,omitempty"`
	ShowOptionText     *bool    `json:"showOptionText,omitempty"`
	OptionLabelStyle   string   `json:"optionLabelStyle,omitempty"`
	OptionLabels       []string `json:"optionLabels,omitempty"`
	MathDirection      string   `json:"mathDirection,omitempty"`
	NumericStyle       string   `json:"numericStyle,omitempty"`
}

type Definition struct {
	ID                    string   `json:"id"`
	SourceQuestionID      string   `json:"sourceQuestionId,omitempty"`
	SourceQuestionVersion int      `json:"sourceQuestionVersion,omitempty"`
	Timestamp             int      `json:"timestamp"`
	RewatchTimestamp      int      `json:"rewatchTimestamp"`
	ActionOnFail          string   `json:"actionOnFail"`
	Required              bool     `json:"mustPass"`
	InlineQuestion        Question `json:"inlineQuestion"`
	Fingerprint           string   `json:"-"`
}

// ProtectedMedia must stay behind authentication. Legacy asset metadata
// links are included because they also require a session.
func (d Definition) ProtectedMedia() bool {
	q := d.InlineQuestion
	if strings.TrimSpace(q.ImageAssetID) != "" || strings.HasPrefix(strings.TrimSpace(q.ImageURL), "/api/v1/media/assets/") {
		return true
	}
	for _, asset := range q.OptionAssetIDs {
		if strings.TrimSpace(asset) != "" {
			return true
		}
	}
	return false
}

func (d Definition) ValidChoice(index int) bool {
	return index >= 0 && index < len(d.InlineQuestion.Options) && d.InlineQuestion.CorrectOptionIndex != nil &&
		*d.InlineQuestion.CorrectOptionIndex >= 0 && *d.InlineQuestion.CorrectOptionIndex < len(d.InlineQuestion.Options)
}
func (d Definition) Correct(index int) bool {
	return d.ValidChoice(index) && *d.InlineQuestion.CorrectOptionIndex == index
}

func Parse(body string) ([]Definition, error) {
	var doc map[string]json.RawMessage
	if json.Unmarshal([]byte(body), &doc) != nil {
		if strings.HasPrefix(strings.TrimSpace(body), "{") && strings.Contains(body, "interactiveQuestions") {
			return nil, ErrDefinition
		}
		return nil, nil
	} // legacy plain text
	raw, ok := doc["interactiveQuestions"]
	if !ok {
		return nil, nil
	}
	var rows []Definition
	if json.Unmarshal(raw, &rows) != nil || len(rows) > 100 {
		return nil, ErrDefinition
	}
	seen := map[string]bool{}
	for i := range rows {
		d := &rows[i]
		if strings.TrimSpace(d.ID) == "" || d.ID != strings.TrimSpace(d.ID) || seen[d.ID] || (d.Required && !d.ValidChoice(0)) {
			return nil, ErrDefinition
		}
		seen[d.ID] = true
		bytes, err := json.Marshal(d)
		if err != nil {
			return nil, ErrDefinition
		}
		sum := sha256.Sum256(bytes)
		d.Fingerprint = hex.EncodeToString(sum[:])
	}
	return rows, nil
}

// PublicContent preserves the lesson body but projects checkpoints through
// explicit DTO fields. For malformed checkpoint collections, publish no keys.
func PublicContent(body string) string {
	var doc map[string]json.RawMessage
	if json.Unmarshal([]byte(body), &doc) != nil {
		if strings.HasPrefix(strings.TrimSpace(body), "{") && strings.Contains(body, "interactiveQuestions") {
			return ""
		}
		return body
	}
	if _, ok := doc["interactiveQuestions"]; !ok {
		return body
	}
	rows, err := Parse(body)
	if err != nil {
		delete(doc, "interactiveQuestions")
	} else {
		for i := range rows {
			rows[i].InlineQuestion.CorrectOptionIndex = nil
		}
		doc["interactiveQuestions"], _ = json.Marshal(rows)
	}
	bytes, err := json.Marshal(doc)
	if err != nil {
		return ""
	}
	return string(bytes)
}

// Result is persisted only by the grader, never accepted from client input.
type Result struct {
	ID          string
	Fingerprint string
	Passed      bool
}
