package application

import (
	"context"
	"strings"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

type ScopedAccessRepository interface {
	ResolveScopedAccess(context.Context, string, []string, string, string, string, commerce.ContentType, bool) (commerce.AccessDecision, error)
}

// CheckFoundationAccess resolves paid foundation access for the exact subject
// and path. Free content is handled by Content before calling this method.
func (s *Service) CheckFoundationAccess(ctx context.Context, userID, pathID, subjectID string) (commerce.AccessDecision, error) {
	return s.checkSubjectPackageAccess(ctx, userID, pathID, subjectID, commerce.ContentFoundation)
}

func (s *Service) CheckLibraryAccess(ctx context.Context, userID, pathID, subjectID string) (commerce.AccessDecision, error) {
	return s.checkSubjectPackageAccess(ctx, userID, pathID, subjectID, commerce.ContentLibrary)
}

func (s *Service) checkSubjectPackageAccess(ctx context.Context, userID, pathID, subjectID string, contentType commerce.ContentType) (commerce.AccessDecision, error) {
	userID, pathID, subjectID = strings.TrimSpace(userID), strings.TrimSpace(pathID), strings.TrimSpace(subjectID)
	if userID == "" || pathID == "" || subjectID == "" {
		return commerce.AccessDecision{}, ErrInvalidInput
	}
	repo, ok := s.repo.(ScopedAccessRepository)
	if !ok {
		return commerce.AccessDecision{}, commerce.ErrConflict
	}
	var schools []string
	var err error
	if s.schools != nil {
		schools, err = s.schools.ActiveSchoolIDsForLicensedContent(ctx, userID, pathID, string(contentType))
		if err != nil {
			return commerce.AccessDecision{}, err
		}
	}
	return repo.ResolveScopedAccess(ctx, userID, schools, pathID, subjectID, "", contentType, true)
}

func (s *Service) CheckAssessmentAccess(
	ctx context.Context,
	userID, pathID, subjectID, courseID string,
	contentType commerce.ContentType,
	packageOnly bool,
) (commerce.AccessDecision, error) {
	userID = strings.TrimSpace(userID)
	pathID = strings.TrimSpace(pathID)
	subjectID = strings.TrimSpace(subjectID)
	courseID = strings.TrimSpace(courseID)
	if userID == "" || pathID == "" ||
		(contentType != commerce.ContentBanks && contentType != commerce.ContentTests && contentType != commerce.ContentMockExams && contentType != commerce.ContentFoundation && contentType != commerce.ContentCourses) {
		return commerce.AccessDecision{}, ErrInvalidInput
	}
	repo, ok := s.repo.(ScopedAccessRepository)
	if !ok {
		return commerce.AccessDecision{}, commerce.ErrConflict
	}
	var schoolIDs []string
	var err error
	if s.schools != nil {
		schoolIDs, err = s.schools.ActiveSchoolIDsForLicensedContent(ctx, userID, pathID, string(contentType))
		if err != nil {
			return commerce.AccessDecision{}, err
		}
	}
	return repo.ResolveScopedAccess(ctx, userID, schoolIDs, pathID, subjectID, courseID, contentType, packageOnly)
}
