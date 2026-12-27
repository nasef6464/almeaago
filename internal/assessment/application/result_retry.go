package application

import (
	"context"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// Read-only same-version guidance; the start repeats the access and budget guards.
type directResultRetryReader interface {
	DirectResultRetryAvailability(context.Context, string, string) (bool, bool, error)
}

func (s *AttemptService) canRetryDirectResult(ctx context.Context, student, attemptID, assessmentID string) bool {
	reader, ok := s.repo.(directResultRetryReader)
	if !ok || assessmentID == "" {
		return false
	}
	available, grant, err := reader.DirectResultRetryAvailability(ctx, student, attemptID)
	if err != nil || !available {
		return false
	}
	scope, err := s.repo.GetPublishedAccessContext(ctx, assessmentID)
	if err != nil {
		return false
	}
	allowed, _, err := s.canAccessDirectAssessment(ctx, student, scope)
	if err != nil {
		return false
	}
	if allowed {
		return true
	}
	_, ok = s.repo.(individuallyGrantedPreparedQuizStarter)
	return ok && grant && scope.AssessmentKind == assessment.KindNormal && scope.BaseAccess == assessment.AccessPrivate
}
