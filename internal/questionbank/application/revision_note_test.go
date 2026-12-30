package application

import (
	"errors"
	"strings"
	"testing"
)

func TestRevisionNoteByteLimit(t *testing.T) {
	for _, note := range []string{"", strings.Repeat("س", 499) + "x", strings.Repeat("س", 500), strings.Repeat("x", 1000), strings.Repeat("س", 500) + "x", strings.Repeat("س", 501)} {
		v := baseVersion()
		v.RevisionNote = "  " + note + "  "
		got, err := normalizeVersion(v)
		if len(note) > 1000 {
			if !errors.Is(err, ErrRevisionNoteTooLong) || !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("%d bytes: %v", len(note), err)
			}
		} else if err != nil || got.RevisionNote != note {
			t.Fatalf("%d bytes changed or rejected: %v", len(note), err)
		}
	}
}
