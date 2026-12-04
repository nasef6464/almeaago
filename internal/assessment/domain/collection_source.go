package domain

import (
	"bytes"
	"encoding/json"
	"errors"
)

var ErrInvalidCollectionSource = errors.New("invalid assessment bank source")

// CollectionSourceIDs reads the explicit source banks from a fixed assessment
// version. An incidental membership never labels an assessment.
func CollectionSourceIDs(presentation json.RawMessage) ([]string, error) {
	if len(presentation) == 0 || !bytes.Contains(presentation, []byte("questionBankCollectionIds")) {
		return nil, nil
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(presentation, &fields); err != nil {
		return nil, ErrInvalidCollectionSource
	}
	raw, exists := fields["questionBankCollectionIds"]
	if !exists {
		return nil, nil
	}
	var ids []string
	if err := json.Unmarshal(raw, &ids); err != nil || len(ids) > 30 {
		return nil, ErrInvalidCollectionSource
	}
	seen := map[string]bool{}
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		normalized, ok := canonicalSelfQuizUUID(id)
		if !ok || normalized != id {
			return nil, ErrInvalidCollectionSource
		}
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out, nil
}

type CollectionLabel struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Color     string `json:"color"`
	SubjectID string `json:"subjectId"`
}
