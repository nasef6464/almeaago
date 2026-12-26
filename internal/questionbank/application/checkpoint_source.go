package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// ResolvePlatformCheckpointQuestion authorizes the actual platform bank and
// pins its current approved revision; client-supplied versions aren't accepted.
func (s *Service) ResolvePlatformCheckpointQuestion(ctx context.Context, actor identity.User, pathID, subjectID, questionID string) (question.ClassroomQuestion, error) {
	if !validUUID(pathID) || !validUUID(subjectID) || !validUUID(questionID) {
		return question.ClassroomQuestion{}, ErrInvalidInput
	}
	if err := s.requireAuthorScope(ctx, actor, pathID, subjectID); err != nil {
		return question.ClassroomQuestion{}, err
	}
	row, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.ClassroomQuestion{}, err
	}
	if row.ID != questionID || row.PathID != pathID || row.SubjectID != subjectID ||
		row.OwnerType != question.OwnerPlatform || strings.TrimSpace(row.OwnerID) != "" ||
		row.WorkflowStatus != question.WorkflowApproved || row.CurrentVersion < 1 {
		return question.ClassroomQuestion{}, ErrForbidden
	}
	repo, ok := s.repo.(ClassroomQuestionRepository)
	if !ok {
		return question.ClassroomQuestion{}, question.ErrConflict
	}
	return NewClassroomReader(repo).ResolveOne(ctx, questionID, row.CurrentVersion)
}
