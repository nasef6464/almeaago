package application

import (
	"context"
	"encoding/hex"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// A nil token previews; a supplied token confirms exactly that preview.
func (s *Service) ChangeMatchingCollectionMembers(ctx context.Context, actor identity.User, collectionID string, q question.ListQuery, add bool, token *string) (question.CollectionFilterResult, error) {
	if !actor.HasRole(identity.RoleAdmin) || actor.ID == "" {
		return question.CollectionFilterResult{}, ErrForbidden
	}
	q.Page, q.Limit = 1, 1 // the list filter is reused, not its pagination
	q.TeacherScopeUserID, q.TeacherScopePrevalidated = "", false
	if !sectionUUID.MatchString(collectionID) || normalizeListQuery(&q) != nil || q.PathID == "" || q.SubjectID == "" {
		return question.CollectionFilterResult{}, ErrInvalidInput
	}
	if token != nil {
		if len(*token) != 64 {
			return question.CollectionFilterResult{}, ErrInvalidInput
		}
		if _, err := hex.DecodeString(*token); err != nil {
			return question.CollectionFilterResult{}, ErrInvalidInput
		}
	}
	repo, ok := s.repo.(interface {
		ChangeMatchingCollectionMembers(context.Context, string, string, question.ListQuery, bool, *string) (question.CollectionFilterResult, error)
	})
	if !ok {
		return question.CollectionFilterResult{}, ErrWorkflow
	}
	return repo.ChangeMatchingCollectionMembers(ctx, actor.ID, collectionID, q, add, token)
}
