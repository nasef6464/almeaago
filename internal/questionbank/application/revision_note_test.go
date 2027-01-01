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

func TestRevisionNoteImportIssue(t *testing.T) {
	hash := strings.Repeat("a", 64)
	svc, repo := importServiceFixture(hash)
	item := validImportItem(hash)
	note := strings.Repeat("س", 500) + "x"
	item.Version.RevisionNote = note
	got, err := svc.Import(t.Context(), importAdmin(), ImportBatchInput{BatchID: "NOTE-BOUNDARY", DryRun: true, Items: []ImportItemInput{item}})
	if err != nil || got.Status != "INVALID" || len(got.Issues) != 1 || got.Issues[0].Code != "REVISION_NOTE_TOO_LONG" || !strings.Contains(got.Issues[0].Message, "revisionNote") || !strings.Contains(got.Issues[0].Message, "1000") || strings.Contains(got.Issues[0].Message, note) || repo.preflightSaved || len(repo.written) != 0 {
		t.Fatalf("expected specific rejection without writes; status=%s err=%v", got.Status, err)
	}
}
