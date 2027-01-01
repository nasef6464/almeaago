package application

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type StemDuplicateRepository interface {
	FindDuplicateStemIndexes(ctx context.Context, items []question.StemDuplicateInput, teacherID string) ([]int, error)
}

// Compare the same sanitized representation used by authoring; no folding of
// math, whitespace within expressions, punctuation, or case.
func (s *Service) DuplicateStemWarnings(ctx context.Context, actor identity.User, items []question.StemDuplicateInput) ([]question.StemDuplicateWarning, bool, error) {
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return nil, false, ErrForbidden
	}
	if len(items) < 1 || len(items) > 100 {
		return nil, false, ErrInvalidInput
	}
	normalized := append([]question.StemDuplicateInput(nil), items...)
	checked := map[[2]string]bool{}
	scopeCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	for i := range normalized {
		item := &normalized[i]
		item.PathID = strings.ToLower(strings.TrimSpace(item.PathID))
		item.SubjectID = strings.ToLower(strings.TrimSpace(item.SubjectID))
		item.ExcludeQuestionID = strings.ToLower(strings.TrimSpace(item.ExcludeQuestionID))
		if !validUUID(item.PathID) || !validUUID(item.SubjectID) || (item.ExcludeQuestionID != "" && !validUUID(item.ExcludeQuestionID)) || len(item.Text) > 16384 {
			return nil, false, ErrInvalidInput
		}
		scope := [2]string{item.PathID, item.SubjectID}
		if !checked[scope] {
			if err := s.requireAuthorScope(scopeCtx, actor, item.PathID, item.SubjectID); err != nil {
				return nil, false, err
			}
			checked[scope] = true
		}
		item.Text = sanitizeQuestionRichText(item.Text)
	}
	teacherID := ""
	if !actor.HasRole(identity.RoleAdmin) {
		teacherID = actor.ID
	}
	repo, ok := s.repo.(StemDuplicateRepository)
	if !ok {
		return nil, false, errors.New("duplicate stem repository unavailable")
	}
	warnings, incomplete := stemWarnings(ctx, repo, normalized, teacherID)
	return warnings, incomplete, nil
}

func withinBatchStemWarnings(items []question.StemDuplicateInput) []question.StemDuplicateWarning {
	type key struct{ path, subject, text string }
	counts := map[key]int{}
	for _, item := range items {
		if item.Text != "" {
			counts[key{item.PathID, item.SubjectID, item.Text}]++
		}
	}
	warnings := []question.StemDuplicateWarning{}
	for i, item := range items {
		if item.Text != "" && counts[key{item.PathID, item.SubjectID, item.Text}] > 1 {
			warnings = append(warnings, question.StemDuplicateWarning{Index: i, WithinBatch: true})
		}
	}
	return warnings
}

// An exact comparison of very short or punctuation-only stems can make a
// trigram index return most of the bank. Keep within-batch advice for those
// items but explicitly mark bank lookup as incomplete.
func searchableStem(text string) bool {
	if len(text) > 16384 {
		return false
	}
	run := 0
	for _, r := range text {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			run++
			if run >= 3 {
				return true
			}
		} else {
			run = 0
		}
	}
	return false
}

func stemWarnings(ctx context.Context, repo StemDuplicateRepository, items []question.StemDuplicateInput, teacherID string) ([]question.StemDuplicateWarning, bool) {
	byIndex := make(map[int]question.StemDuplicateWarning, len(items))
	for _, w := range withinBatchStemWarnings(items) {
		byIndex[w.Index] = w
	}
	var searchable []question.StemDuplicateInput
	var originals []int
	incomplete := false
	for i, item := range items {
		if item.Text == "" {
			continue
		}
		if !searchableStem(item.Text) {
			incomplete = true
			continue
		}
		searchable = append(searchable, item)
		originals = append(originals, i)
	}
	if len(searchable) > 0 {
		if repo == nil {
			incomplete = true
		} else {
			lookupCtx, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
			indexes, err := repo.FindDuplicateStemIndexes(lookupCtx, searchable, teacherID)
			cancel()
			if err != nil {
				incomplete = true
			} else {
				for _, i := range indexes {
					if i < 0 || i >= len(originals) {
						incomplete = true
						continue
					}
					index := originals[i]
					w := byIndex[index]
					w.Index = index
					w.Existing = true
					byIndex[index] = w
				}
			}
		}
	}
	out := []question.StemDuplicateWarning{}
	for i := range items {
		if w, ok := byIndex[i]; ok {
			out = append(out, w)
		}
	}
	return out, incomplete
}

// mergeDuplicateChoiceWarnings adds advisory duplicate-choice flags to the
// dry-run warnings, preserving existing stem warnings per index.
func mergeDuplicateChoiceWarnings(warnings []question.StemDuplicateWarning, commands []question.ImportCommand) []question.StemDuplicateWarning {
	byIndex := make(map[int]int, len(warnings))
	for i, w := range warnings {
		byIndex[w.Index] = i
	}
	for i, command := range commands {
		v := command.Create.Version
		presentation, err := question.ParseLearnerPresentation(v.SourceMeta)
		if err != nil || !hasDuplicateVisibleChoices(v.QuestionType, v.OptionsEmbeddedInImage, presentation, v.Options) {
			continue
		}
		if pos, ok := byIndex[i]; ok {
			warnings[pos].DuplicateChoices = true
		} else {
			byIndex[i] = len(warnings)
			warnings = append(warnings, question.StemDuplicateWarning{Index: i, DuplicateChoices: true})
		}
	}
	return warnings
}
