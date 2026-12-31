package application

import (
	"context"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

// Permission-aware platform repositories distinguish a legacy scoped trainer
// (nil permissions) from a trainer whose manager denied every capability.
type trainerAccessReader interface {
	TrainerAuthorAccess(context.Context, string, string, string) (bool, *content.TrainerPermissions, error)
}

type authorGrant func(content.TrainerPermissions) bool

func coursesGrant(p content.TrainerPermissions) bool   { return p.ManageCourses }
func lessonsGrant(p content.TrainerPermissions) bool   { return p.ManageLessons }
func libraryGrant(p content.TrainerPermissions) bool   { return p.ManageLibrary }
func questionsGrant(p content.TrainerPermissions) bool { return p.ManageQuestions }

type grantedAuthorScope struct {
	scope AuthorScope
	grant authorGrant
}

func (s grantedAuthorScope) CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error) {
	combined, ok := s.scope.(*CombinedAuthorScope)
	if !ok {
		combined = NewCombinedAuthorScope(s.scope, nil)
	}
	return combined.canAuthorFor(ctx, userID, pathID, subjectID, s.grant)
}

func (s *CombinedAuthorScope) canAuthorFor(ctx context.Context, userID, pathID, subjectID string, grant authorGrant) (bool, error) {
	platform, school := s.platform, s.school
	if reader, ok := platform.(trainerAccessReader); ok && grant != nil {
		scoped, permissions, err := reader.TrainerAuthorAccess(ctx, userID, pathID, subjectID)
		if err != nil {
			return false, err
		}
		// A denial on a scoped trainer must not fall through to a second role.
		if scoped {
			return permissions == nil || grant(*permissions), nil
		}
	} else if platform != nil {
		allowed, err := platform.CanAuthor(ctx, userID, pathID, subjectID)
		if allowed || err != nil {
			return allowed, err
		}
	}
	if school == nil {
		return false, nil
	}
	return school.CanTeachSubject(ctx, userID, pathID, subjectID)
}

func QuestionAuthorScope(scope AuthorScope) AuthorScope {
	return grantedAuthorScope{scope, questionsGrant}
}

// Imports use only platform assignments, not school-teacher fallback.
type QuestionImportScope struct {
	AuthorScope
	ReviewerScope
}
type ReviewerScope interface {
	CanReviewQuestions(context.Context, string, string, string) (bool, error)
}
