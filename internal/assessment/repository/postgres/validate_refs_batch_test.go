package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// refsQueryCounterTx answers the boolean validateRefs checks and records every
// statement so the test can prove sections and questions are checked in batches.
type refsQueryCounterTx struct {
	pgx.Tx
	queries       []string
	failQuestions bool
}

func (t *refsQueryCounterTx) QueryRow(_ context.Context, sql string, _ ...any) pgx.Row {
	t.queries = append(t.queries, sql)
	ok := !(t.failQuestions && strings.Contains(sql, "requested(question_id"))
	return scriptedRow{scan: func(dest ...any) error {
		if len(dest) != 1 {
			return fmt.Errorf("validateRefs check has %d destinations, want 1", len(dest))
		}
		flag, isBool := dest[0].(*bool)
		if !isBool {
			return fmt.Errorf("validateRefs check destination is %T, want *bool", dest[0])
		}
		*flag = ok
		return nil
	}}
}

func validateRefsBatchWrite() assessment.Write {
	sections := make([]assessment.Section, 0, 3)
	subjects := []string{
		"40000000-0000-4000-8000-000000000011",
		"40000000-0000-4000-8000-000000000012",
		"40000000-0000-4000-8000-000000000013",
	}
	for i := range 3 {
		sections = append(sections, assessment.Section{
			ID:        fmt.Sprintf("40000000-0000-4000-8000-00000000002%d", i+1),
			SubjectID: subjects[i],
		})
	}
	questions := make([]assessment.QuestionPlacement, 0, 4)
	for i := range 4 {
		questions = append(questions, assessment.QuestionPlacement{
			QuestionID:      fmt.Sprintf("40000000-0000-4000-8000-00000000003%d", i+1),
			QuestionVersion: 1,
			SectionID:       sections[i%len(sections)].ID,
		})
	}
	return assessment.Write{
		OwnerType: assessment.OwnerPlatform,
		Version: assessment.Version{
			PathID:    "40000000-0000-4000-8000-000000000001",
			SubjectID: "40000000-0000-4000-8000-000000000002",
			Kind:      assessment.KindMock,
		},
		Sections:  sections,
		Questions: questions,
	}
}

func TestValidateRefsBatchesSectionAndQuestionChecks(t *testing.T) {
	tx := &refsQueryCounterTx{}
	if err := New(nil, nil).validateRefs(context.Background(), tx, validateRefsBatchWrite()); err != nil {
		t.Fatalf("validateRefs: %v", err)
	}
	if len(tx.queries) != 3 {
		t.Fatalf("want 3 batched queries (path, section subjects, questions); got %d", len(tx.queries))
	}
	if got := tx.queries[0]; !strings.Contains(got, "FROM paths p") {
		t.Fatalf("first query is not the path check: %s", got)
	}
	if got := tx.queries[1]; !strings.Contains(got, "unnest($1::uuid[])") {
		t.Fatalf("section subjects were not checked in one uuid array batch: %s", got)
	}
	if got := tx.queries[2]; !strings.Contains(got, "unnest($1::uuid[], $2::int[], $3::text[])") {
		t.Fatalf("questions were not checked in one unnest batch: %s", got)
	}
}

func TestValidateRefsRejectsOneInvalidQuestionInBatch(t *testing.T) {
	tx := &refsQueryCounterTx{failQuestions: true}
	err := New(nil, nil).validateRefs(context.Background(), tx, validateRefsBatchWrite())
	if !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("want ErrConflict for an invalid question in the batch, got %v", err)
	}
	if len(tx.queries) != 3 {
		t.Fatalf("want 3 batched queries before the conflict; got %d", len(tx.queries))
	}
}

func TestSubjectSpecializedMockRejectsAnotherSubjectSection(t *testing.T) {
	w := validateRefsBatchWrite()
	w.Version.MockCategory = "specialized"
	tx := &refsQueryCounterTx{}
	if err := New(nil, nil).validateRefs(context.Background(), tx, w); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("subject-bound specialized mock accepted cross-subject section: %v", err)
	}
}
