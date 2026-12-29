package application

import (
	"context"
	"encoding/hex"
	"errors"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

type cttShadowReader interface {
	ReadCTTShadow(context.Context, learning.CTTScope) (learning.CTTReport, error)
}

// WithSyntheticCTTPreview must only be enabled for disposable fixture data.
func (s *Service) WithSyntheticCTTPreview(enabled bool) *Service {
	s.syntheticCTTPreview = enabled
	return s
}

func (s *Service) AdminItemStatistics(ctx context.Context, actor identity.User, assessmentID string, assessmentVersion int, pathID, subjectID, month string) (learning.CTTDiagnostic, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return learning.CTTDiagnostic{}, ErrForbidden
	}
	// Completed non-overlapping UTC months only, never arbitrary date ranges,
	// school/learner filters or caller-supplied policy thresholds.
	from, err := time.Parse("2006-01", month)
	if err != nil || len(month) != 7 || from.Year() < 2000 || from.Format("2006-01") != month || !coverageUUID.MatchString(assessmentID) || !coverageUUID.MatchString(pathID) || !coverageUUID.MatchString(subjectID) || assessmentVersion < 1 || assessmentVersion > 2147483647 {
		return learning.CTTDiagnostic{}, ErrInvalidInput
	}
	until := from.AddDate(0, 1, 0)
	if until.After(time.Now().UTC()) {
		return learning.CTTDiagnostic{}, ErrInvalidInput
	}
	if s == nil {
		return learning.CTTDiagnostic{}, ErrNotFound
	}
	if !s.syntheticCTTPreview {
		return learning.CTTDiagnostic{AssessmentID: strings.ToLower(assessmentID), AssessmentVersion: assessmentVersion, PathID: strings.ToLower(pathID), SubjectID: strings.ToLower(subjectID), Month: month, PolicyVersion: learning.CTTDiagnosticPolicy, Status: "awaiting_privacy_policy", MinimumCohort: learning.CTTReleaseMinimum, MinimumComplete: learning.CTTReleaseMinimumComplete, Items: []learning.CTTDiagnosticItem{}}, nil
	}
	reader, ok := s.repo.(cttShadowReader)
	if !ok {
		return learning.CTTDiagnostic{}, ErrNotFound
	}
	scope := learning.CTTScope{
		AssessmentID: strings.ToLower(assessmentID), AssessmentVersion: assessmentVersion, PathID: strings.ToLower(pathID), SubjectID: strings.ToLower(subjectID),
		From: from, Until: until, PolicyVersion: learning.CTTDiagnosticPolicy, MinComplete: learning.CTTReleaseMinimumComplete,
	}
	raw, err := reader.ReadCTTShadow(ctx, scope)
	if errors.Is(err, learning.ErrInvalidCTT) {
		return learning.CTTDiagnostic{}, ErrNotFound
	}
	if err != nil {
		return learning.CTTDiagnostic{}, err
	}
	// A private, server-generated raw revision must exist. Never trust a
	// caller-supplied revision or emit a report for a different scope.
	digest, decodeErr := hex.DecodeString(raw.Scope.DataRevision)
	if decodeErr != nil || len(digest) != 32 || raw.Scope.AssessmentID != scope.AssessmentID || raw.Scope.AssessmentVersion != scope.AssessmentVersion || raw.Scope.PathID != scope.PathID || raw.Scope.SubjectID != scope.SubjectID ||
		!raw.Scope.From.Equal(scope.From) || !raw.Scope.Until.Equal(scope.Until) || raw.Scope.PolicyVersion != scope.PolicyVersion || raw.Scope.MinComplete != scope.MinComplete {
		return learning.CTTDiagnostic{}, ErrNotFound
	}
	return learning.ReleaseCTTDiagnostic(raw)
}
