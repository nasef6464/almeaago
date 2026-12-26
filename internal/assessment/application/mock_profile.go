package application

import (
	"bytes"
	"encoding/json"
	"errors"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// A full-length structural simulation is optional. It reproduces the published
// total duration and block size, not the official question allocation or score.
const fullQudratStructureProfile = "qudrat_full_120"

var ErrFullQudratStructure = errors.New("full timed mock structure incomplete")

func readFullQudratProfile(raw json.RawMessage) (bool, error) {
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 {
		return false, nil
	}
	if !json.Valid(raw) {
		return false, ErrInvalidInput
	}
	if raw[0] != '{' {
		return false, nil
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return false, ErrInvalidInput
	}
	value, exists := fields["mockStructureProfile"]
	if !exists {
		return false, nil
	}
	var profile string
	if err := json.Unmarshal(value, &profile); err != nil || profile != fullQudratStructureProfile {
		return false, ErrInvalidInput
	}
	return true, nil
}
func validateFullQudratShape(a assessment.Assessment) error {
	full, err := readFullQudratProfile(a.Version.Presentation)
	if err != nil {
		return ErrFullQudratStructure
	}
	if !full {
		return nil
	}
	v := a.Version
	if v.Kind != assessment.KindMock || v.MockCategory != "qudrat" || v.SubjectID != "" ||
		v.MockPresentationMode != "qiyas_strict" || v.MockStrictSectionLock == nil || !*v.MockStrictSectionLock ||
		v.TimeLimitSeconds == nil || *v.TimeLimitSeconds != 7500 || len(a.Sections) != 5 || len(a.Questions) != 120 {
		return ErrFullQudratStructure
	}
	counts := make(map[string]int, 5)
	for _, section := range a.Sections {
		if _, exists := counts[section.ID]; exists || section.ID == "" || !section.StrictLock || section.TimeLimitSeconds == nil || *section.TimeLimitSeconds != 1500 {
			return ErrFullQudratStructure
		}
		counts[section.ID] = 0
	}
	for _, question := range a.Questions {
		if _, exists := counts[question.SectionID]; !exists {
			return ErrFullQudratStructure
		}
		counts[question.SectionID]++
	}
	for _, count := range counts {
		if count != 24 {
			return ErrFullQudratStructure
		}
	}
	return nil
}
