package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type stubRepo struct {
	grantCalled bool
}

func (s *stubRepo) EnsureAccount(context.Context, rewards.SubjectType, string) (rewards.Account, error) {
	return rewards.Account{}, nil
}
func (s *stubRepo) GetAccountSummary(context.Context, rewards.SubjectType, string, int) (rewards.AccountSummary, error) {
	return rewards.AccountSummary{}, nil
}
func (s *stubRepo) ListCampaigns(context.Context) ([]rewards.Campaign, error) { return nil, nil }
func (s *stubRepo) CreateCampaignWithBudget(context.Context, CreateCampaignInput) (rewards.Campaign, rewards.Budget, error) {
	return rewards.Campaign{}, rewards.Budget{}, nil
}
func (s *stubRepo) CreateRule(context.Context, CreateRuleInput) (rewards.Rule, error) {
	return rewards.Rule{}, nil
}
func (s *stubRepo) RecordEventGrant(context.Context, GrantEventInput) (GrantEventResult, error) {
	s.grantCalled = true
	return GrantEventResult{}, nil
}
func (s *stubRepo) ReserveSpend(context.Context, ReserveSpendInput) (ReserveSpendResult, error) {
	return ReserveSpendResult{}, nil
}
func (s *stubRepo) ConfirmRedemption(context.Context, string, string, string) (rewards.Redemption, error) {
	return rewards.Redemption{}, nil
}
func (s *stubRepo) ReleaseRedemption(context.Context, string, string, string, string) (rewards.Redemption, error) {
	return rewards.Redemption{}, nil
}
func (s *stubRepo) ReverseEntry(context.Context, string, string, string, string) (rewards.LedgerEntry, error) {
	return rewards.LedgerEntry{}, nil
}
func (s *stubRepo) RecordAdjustment(context.Context, AdjustmentInput) (rewards.LedgerEntry, error) {
	return rewards.LedgerEntry{}, nil
}
func (s *stubRepo) ReconcileAccount(context.Context, string) (rewards.ReconciliationReport, error) {
	return rewards.ReconciliationReport{}, nil
}
func (s *stubRepo) ListAchievements(context.Context, string) ([]rewards.AchievementItem, error) {
	return nil, nil
}
func (s *stubRepo) UnlockMatchingAchievements(context.Context, string, string, string, int64) error {
	return nil
}

func TestKillSwitchBlocksNewGrantsWithoutErroringExistingReads(t *testing.T) {
	repo := &stubRepo{}
	svc := NewService(repo)
	svc.SetNewGrantsEnabled(false)

	_, err := svc.RecordEventGrant(context.Background(), GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      "u-1",
		RuleCode:       "lesson_qualified",
		SourceEvent:    "LessonQualified",
		SourceEventID:  "ev-1",
		IdempotencyKey: "idem-1",
	})
	if !errors.Is(err, rewards.ErrKillSwitchActive) {
		t.Fatalf("expected ErrKillSwitchActive, got %v", err)
	}
	if repo.grantCalled {
		t.Fatal("expected repo.RecordEventGrant not to be called when kill switch is active")
	}
	if _, err := svc.GetMyAccountSummary(context.Background(), identity.User{ID: "u-1"}, 10); err != nil {
		t.Fatalf("reads must still succeed when kill switch is active, got %v", err)
	}
}

func TestValidationRejectsEmptyOrZeroInputs(t *testing.T) {
	svc := NewService(&stubRepo{})
	if _, err := svc.ReserveSpend(context.Background(), ReserveSpendInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      "u-1",
		APAmount:       0,
		TargetKind:     "course",
		TargetID:       "c-1",
		IdempotencyKey: "k-1",
	}); !errors.Is(err, rewards.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for 0 AP spend, got %v", err)
	}
	if _, err := svc.ReverseEntry(context.Background(), "e-1", "k-1", "   ", "admin-1"); !errors.Is(err, rewards.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for blank reversal reason, got %v", err)
	}
}

func TestLevelForXP(t *testing.T) {
	cases := []struct {
		xp   int64
		want rewards.LevelCode
	}{
		{0, rewards.LevelBronze},
		{999, rewards.LevelBronze},
		{1000, rewards.LevelSilver},
		{3000, rewards.LevelGold},
		{7500, rewards.LevelPlatinum},
		{15000, rewards.LevelDiamond},
		{30000, rewards.LevelElite},
	}
	for _, tc := range cases {
		if got := rewards.LevelForXP(tc.xp); got != tc.want {
			t.Fatalf("LevelForXP(%d) = %s, want %s", tc.xp, got, tc.want)
		}
	}
}
