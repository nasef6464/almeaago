package application

import (
	"context"
	"strings"
	"unicode/utf8"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type collectionRepository interface {
	ListCollections(context.Context, string, string) ([]question.Collection, error)
	SaveCollection(context.Context, string, question.Collection) (question.Collection, error)
	QuestionCollectionIDs(context.Context, string) ([]string, error)
	SetQuestionCollectionIDs(context.Context, string, string, []string) error
}

func (s *Service) ListCollections(ctx context.Context, actor identity.User, path, subject string) ([]question.Collection, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	if !sectionUUID.MatchString(path) || !sectionUUID.MatchString(subject) {
		return nil, ErrInvalidInput
	}
	r, ok := s.repo.(collectionRepository)
	if !ok {
		return nil, ErrWorkflow
	}
	return r.ListCollections(ctx, path, subject)
}

func (s *Service) SaveCollection(ctx context.Context, actor identity.User, c question.Collection) (question.Collection, error) {
	if !actor.HasRole(identity.RoleAdmin) || actor.ID == "" {
		return question.Collection{}, ErrForbidden
	}
	c.Name = strings.TrimSpace(c.Name)
	c.Description = strings.TrimSpace(c.Description)
	if utf8.RuneCountInString(c.Description) > 500 || c.SortOrder < 0 || c.SortOrder > 1000000 {
		return question.Collection{}, ErrInvalidInput
	}
	if c.Rule != nil {
		rule := *c.Rule
		rule.Source = strings.TrimSpace(rule.Source)
		if utf8.RuneCountInString(rule.Source) > 160 || (rule.Year != nil && (*rule.Year < 1900 || *rule.Year > 2200)) {
			return question.Collection{}, ErrInvalidInput
		}
		c.Rule = &rule
	}

	if !sectionUUID.MatchString(c.PathID) || !sectionUUID.MatchString(c.SubjectID) || (c.ID != "" && !sectionUUID.MatchString(c.ID)) || c.Name == "" || utf8.RuneCountInString(c.Name) > 80 {
		return question.Collection{}, ErrInvalidInput
	}
	switch c.Color {
	case "blue", "red", "green", "gray", "violet":
	default:
		return question.Collection{}, ErrInvalidInput
	}
	r, ok := s.repo.(collectionRepository)
	if !ok {
		return question.Collection{}, ErrWorkflow
	}
	return r.SaveCollection(ctx, actor.ID, c)
}

func normalizeCollectionIDs(input []string) ([]string, error) {
	if len(input) > 30 {
		return nil, ErrInvalidInput
	}
	out := make([]string, 0, len(input))
	seen := map[string]bool{}
	for _, v := range input {
		v = strings.ToLower(strings.TrimSpace(v))
		if !sectionUUID.MatchString(v) {
			return nil, ErrInvalidInput
		}
		if !seen[v] {
			out = append(out, v)
			seen[v] = true
		}
	}
	return out, nil
}

func (s *Service) QuestionCollectionIDs(ctx context.Context, actor identity.User, id string) ([]string, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	if !sectionUUID.MatchString(id) {
		return nil, ErrInvalidInput
	}
	r, ok := s.repo.(collectionRepository)
	if !ok {
		return nil, ErrWorkflow
	}
	return r.QuestionCollectionIDs(ctx, id)
}
func (s *Service) SetQuestionCollectionIDs(ctx context.Context, actor identity.User, id string, values []string) error {
	if !actor.HasRole(identity.RoleAdmin) || actor.ID == "" {
		return ErrForbidden
	}
	if !sectionUUID.MatchString(id) {
		return ErrInvalidInput
	}
	ids, e := normalizeCollectionIDs(values)
	if e != nil {
		return e
	}
	r, ok := s.repo.(collectionRepository)
	if !ok {
		return ErrWorkflow
	}
	return r.SetQuestionCollectionIDs(ctx, actor.ID, id, ids)
}

func (s *Service) CollectionCatalog(ctx context.Context, path, subject, surface string) ([]question.Collection, error) {
	if !sectionUUID.MatchString(path) || (subject != "" && !sectionUUID.MatchString(subject)) {
		return nil, ErrInvalidInput
	}
	switch surface {
	case "mocks":
	case "training", "skills", "tests", "library":
		if subject == "" {
			return nil, ErrInvalidInput
		}
	default:
		return nil, ErrInvalidInput
	}
	r, ok := s.repo.(interface {
		CollectionCatalog(context.Context, string, string, string) ([]question.Collection, error)
	})
	if !ok {
		return nil, ErrWorkflow
	}
	return r.CollectionCatalog(ctx, path, subject, surface)
}

func (s *Service) ChangeCollectionMembers(ctx context.Context, actor identity.User, collectionID string, questionIDs []string, add bool) (int, error) {
	if !actor.HasRole(identity.RoleAdmin) || actor.ID == "" {
		return 0, ErrForbidden
	}
	if !sectionUUID.MatchString(collectionID) || len(questionIDs) < 1 || len(questionIDs) > 100 {
		return 0, ErrInvalidInput
	}
	ids := make([]string, 0, len(questionIDs))
	seen := map[string]bool{}
	for _, id := range questionIDs {
		id = strings.ToLower(strings.TrimSpace(id))
		if !sectionUUID.MatchString(id) {
			return 0, ErrInvalidInput
		}
		if !seen[id] {
			ids = append(ids, id)
			seen[id] = true
		}
	}
	repo, ok := s.repo.(interface {
		ChangeCollectionMembers(context.Context, string, string, []string, bool) (int, error)
	})
	if !ok {
		return 0, ErrWorkflow
	}
	return repo.ChangeCollectionMembers(ctx, actor.ID, collectionID, ids, add)
}
