package application

import (
	"context"
	"math"
	"time"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type LearningReminderStore interface {
	GetLearningReminderPolicy(context.Context, string) (communication.LearningReminderPolicy, error)
	SaveLearningReminderPolicy(context.Context, string, communication.LearningReminderPolicy, int) (communication.LearningReminderPolicy, error)
}

type LearningReminderService struct{ store LearningReminderStore }

func NewLearningReminderService(store LearningReminderStore) *LearningReminderService {
	return &LearningReminderService{store: store}
}

func requireStudent(actor identity.User) error {
	if requireActor(actor) != nil || !actor.HasRole(identity.RoleStudent) {
		return ErrForbidden
	}
	return nil
}

func (s *LearningReminderService) Get(ctx context.Context, actor identity.User) (communication.LearningReminderPolicy, error) {
	if err := requireStudent(actor); err != nil {
		return communication.LearningReminderPolicy{}, err
	}
	return s.store.GetLearningReminderPolicy(ctx, actor.ID)
}

func (s *LearningReminderService) Save(ctx context.Context, actor identity.User, p communication.LearningReminderPolicy, expected int) (communication.LearningReminderPolicy, error) {
	if err := requireStudent(actor); err != nil {
		return communication.LearningReminderPolicy{}, err
	}
	if expected < 0 || expected > math.MaxInt32 {
		return communication.LearningReminderPolicy{}, ErrInvalidInput
	}
	normalized, err := communication.NormalizeLearningReminderPolicy(p)
	if err != nil {
		return communication.LearningReminderPolicy{}, ErrInvalidInput
	}
	return s.store.SaveLearningReminderPolicy(ctx, actor.ID, normalized, expected)
}

func (s *LearningReminderService) Preview(actor identity.User, p communication.LearningReminderPolicy, now time.Time) ([]time.Time, error) {
	if err := requireStudent(actor); err != nil {
		return nil, err
	}
	out, err := communication.LearningReminderOccurrences(p, now)
	if err != nil {
		return nil, ErrInvalidInput
	}
	return out, nil
}
