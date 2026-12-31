package application

import "context"

type AuthorScope interface {
	CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error)
}

type SchoolAuthorScope interface {
	CanTeachSubject(ctx context.Context, userID, pathID, subjectID string) (bool, error)
}

type CombinedAuthorScope struct {
	platform AuthorScope
	school   SchoolAuthorScope
}

func NewCombinedAuthorScope(platform AuthorScope, school SchoolAuthorScope) *CombinedAuthorScope {
	return &CombinedAuthorScope{platform: platform, school: school}
}

func (s *CombinedAuthorScope) CanAuthor(
	ctx context.Context,
	userID string,
	pathID string,
	subjectID string,
) (bool, error) {
	return s.canAuthorFor(ctx, userID, pathID, subjectID, nil)
}
