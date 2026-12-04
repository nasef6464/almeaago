package application

import (
	"context"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

const goalParticipationNotice = "independent-goal-pilot-v1"
const goalParticipationPageSize = 20

type GoalParticipationRepository interface {
	ListGoalParticipations(context.Context, string, string, string, int, int) ([]learning.GoalParticipation, string, error)
	JoinGoalParticipation(context.Context, string, string, string, string, string, string, time.Time) error
	WithdrawGoalParticipation(context.Context, string, string, string, string) error
}

type GoalParticipationService struct {
	repo      GoalParticipationRepository
	accepting bool
}

func NewGoalParticipationService(repo GoalParticipationRepository, accepting bool) *GoalParticipationService {
	return &GoalParticipationService{repo: repo, accepting: accepting}
}

func (s *GoalParticipationService) List(ctx context.Context, actor identity.User, page int, goalID, version string) (learning.GoalParticipationPage, error) {
	if err := requireStudent(actor); err != nil {
		return learning.GoalParticipationPage{}, err
	}
	if page < 1 || page > 10000 || ((goalID != "" || version != "") && !validGoalRevision(goalID, version)) {
		return learning.GoalParticipationPage{}, ErrInvalidInput
	}
	items, revision, err := s.repo.ListGoalParticipations(ctx, actor.ID, strings.ToLower(goalID), version, (page-1)*goalParticipationPageSize, goalParticipationPageSize+1)
	if err != nil {
		return learning.GoalParticipationPage{}, err
	}
	hasMore := len(items) > goalParticipationPageSize
	if hasMore {
		items = items[:goalParticipationPageSize]
	}
	out := learning.GoalParticipationPage{Revision: revision, Accepting: s.accepting, Items: items, HasMore: hasMore && page < 10000}
	if s.accepting {
		out.NoticeVersion = goalParticipationNotice
	}
	return out, nil
}

func (s *GoalParticipationService) Join(ctx context.Context, actor identity.User, pathID, goalID, version, notice, revision string) error {
	if err := requireStudent(actor); err != nil {
		return err
	}
	if !s.accepting {
		return learning.ErrNotFound
	}
	if !learningScopeUUID.MatchString(pathID) || !validGoalRevision(goalID, version) || notice != goalParticipationNotice || !learningScopeUUID.MatchString(revision) {
		return ErrInvalidInput
	}
	return s.repo.JoinGoalParticipation(ctx, actor.ID, strings.ToLower(pathID), strings.ToLower(goalID), version, notice, strings.ToLower(revision), time.Now().UTC())
}

func (s *GoalParticipationService) Withdraw(ctx context.Context, actor identity.User, goalID, version, revision string) error {
	if err := requireStudent(actor); err != nil {
		return err
	}
	if !validGoalRevision(goalID, version) || !learningScopeUUID.MatchString(revision) {
		return ErrInvalidInput
	}
	return s.repo.WithdrawGoalParticipation(ctx, actor.ID, strings.ToLower(goalID), version, strings.ToLower(revision))
}
