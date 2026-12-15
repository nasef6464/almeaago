package application

import (
	"context"
	"errors"
	"fmt"
	"strings"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

var ErrClassroomQuestionUnavailable = errors.New("classroom question unavailable")

type ClassroomQuestionRepository interface {
	ClassroomList(context.Context, string, string, string, int, int) (question.ClassroomQuestionPage, error)
	ClassroomBatch(context.Context, []string, string) ([]question.ClassroomQuestion, error)
	ClassroomBatchByRefs(context.Context, []question.ReviewRef) ([]question.ClassroomQuestion, error)
}

type ClassroomReader struct {
	repo ClassroomQuestionRepository
}

func NewClassroomReader(repo ClassroomQuestionRepository) *ClassroomReader {
	return &ClassroomReader{repo: repo}
}

// List returns one bounded page (default 30, hard maximum 50) of approved
// classroom questions for a subject, optionally narrowed to one skill so
// the teacher picker never pulls an unbounded bank listing.
func (r *ClassroomReader) List(
	ctx context.Context,
	subjectID, search, skillID string,
	page, limit int,
) (question.ClassroomQuestionPage, error) {
	subjectID = strings.TrimSpace(subjectID)
	search = strings.TrimSpace(search)
	skillID = strings.TrimSpace(skillID)
	if !validUUID(subjectID) || len(search) > 160 || (skillID != "" && !validUUID(skillID)) {
		return question.ClassroomQuestionPage{}, ErrInvalidInput
	}
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 30
	}
	if page > 10000 || limit > 50 {
		return question.ClassroomQuestionPage{}, ErrInvalidInput
	}
	return r.repo.ClassroomList(ctx, subjectID, search, skillID, page, limit)
}

func (r *ClassroomReader) Resolve(
	ctx context.Context,
	questionIDs []string,
	subjectID string,
) ([]question.ClassroomQuestion, error) {
	subjectID = strings.TrimSpace(subjectID)
	if subjectID == "" || len(questionIDs) < 1 || len(questionIDs) > 30 {
		return nil, ErrInvalidInput
	}
	seen := make(map[string]struct{}, len(questionIDs))
	normalized := make([]string, 0, len(questionIDs))
	for _, raw := range questionIDs {
		id := strings.TrimSpace(raw)
		if !validUUID(id) {
			return nil, ErrInvalidInput
		}
		if _, exists := seen[id]; exists {
			return nil, ErrInvalidInput
		}
		seen[id] = struct{}{}
		normalized = append(normalized, id)
	}
	rows, err := r.repo.ClassroomBatch(ctx, normalized, subjectID)
	if err != nil {
		return nil, err
	}
	return validateClassroomRows(rows, len(normalized))
}

func (r *ClassroomReader) ResolveOne(
	ctx context.Context,
	questionID string,
	version int,
) (question.ClassroomQuestion, error) {
	questionID = strings.TrimSpace(questionID)
	if !validUUID(questionID) || version < 1 {
		return question.ClassroomQuestion{}, ErrInvalidInput
	}
	rows, err := r.repo.ClassroomBatchByRefs(ctx, []question.ReviewRef{{QuestionID: questionID, Version: version}})
	if err != nil {
		return question.ClassroomQuestion{}, err
	}
	rows, err = validateClassroomRows(rows, 1)
	if err != nil {
		return question.ClassroomQuestion{}, err
	}
	return rows[0], nil
}

func (r *ClassroomReader) ResolveRefs(
	ctx context.Context,
	refs []question.ReviewRef,
) ([]question.ClassroomQuestion, error) {
	if len(refs) == 0 {
		return []question.ClassroomQuestion{}, nil
	}
	// Bounded by the session cap: a batch session keeps every published
	// question visible to students (30 at creation plus appended batches
	// of 20), so the old 50 cap would break long sessions. Appends enforce
	// the same MaxSessionQuestions total, so a writable session is always
	// readable here; the bound still caps one state read's payload.
	if len(refs) > realtime.MaxSessionQuestions {
		return nil, ErrInvalidInput
	}
	seen := make(map[string]struct{}, len(refs))
	normalized := make([]question.ReviewRef, 0, len(refs))
	for _, ref := range refs {
		ref.QuestionID = strings.TrimSpace(ref.QuestionID)
		if !validUUID(ref.QuestionID) || ref.Version < 1 {
			return nil, ErrInvalidInput
		}
		key := ref.QuestionID + ":" + fmt.Sprint(ref.Version)
		if _, exists := seen[key]; exists {
			return nil, ErrInvalidInput
		}
		seen[key] = struct{}{}
		normalized = append(normalized, ref)
	}
	rows, err := r.repo.ClassroomBatchByRefs(ctx, normalized)
	if err != nil {
		return nil, err
	}
	return validateClassroomRows(rows, len(normalized))
}

func validateClassroomRows(rows []question.ClassroomQuestion, expected int) ([]question.ClassroomQuestion, error) {
	if len(rows) != expected {
		return nil, ErrClassroomQuestionUnavailable
	}
	for _, row := range rows {
		if row.QuestionType != question.QuestionMCQ && row.QuestionType != question.QuestionTrueFalse {
			return nil, ErrClassroomQuestionUnavailable
		}
		if row.CorrectOptionIndex == nil {
			return nil, ErrClassroomQuestionUnavailable
		}
		if *row.CorrectOptionIndex < 0 || *row.CorrectOptionIndex >= len(row.Options) {
			return nil, ErrClassroomQuestionUnavailable
		}
	}
	return rows, nil
}
