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
	killSwitch  bool
}

func (s *stubRepo) EnsureAccount(context.Context, rewards.SubjectType, string) (rewards.Account, error) {
	return rewards.Account{}, nil
}
func (s *stubRepo) GetAccountSummary(context.Context, rewards.SubjectType, string, int) (rewards.AccountSummary, error) {
	return rewards.AccountSummary{}, nil
}
func (s *stubRepo) SubmitNomination(context.Context, string, rewards.NominationInput) (rewards.Nomination, error) {
	return rewards.Nomination{}, nil
}
func (s *stubRepo) ListNominations(context.Context, string, bool, string, string) ([]rewards.Nomination, error) {
	return nil, nil
}
func (s *stubRepo) FinishNomination(context.Context, string, string, bool) error { return nil }
func (s *stubRepo) ListAppeals(context.Context, string, string, bool) ([]rewards.Appeal, error) {
	return []rewards.Appeal{}, nil
}
func (s *stubRepo) SubmitAppeal(context.Context, string, string, string) error { return nil }
func (s *stubRepo) ReplyAppeal(context.Context, string, string, string) error  { return nil }

func (s *stubRepo) AdminActivity(context.Context) (rewards.AdminActivity, error) {
	return rewards.AdminActivity{}, nil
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
func (s *stubRepo) PendingBudgets(context.Context, string) ([]rewards.ReviewBudget, error) {
	return nil, rewards.ErrReviewForbidden
}
func (s *stubRepo) ApproveBudget(context.Context, string, string, int, int64) error {
	return rewards.ErrReviewForbidden
}
func (s *stubRepo) ReconcileBudgets(context.Context) ([]rewards.BudgetReconciliationReport, error) {
	return []rewards.BudgetReconciliationReport{}, nil
}
func (s *stubRepo) ReconcileBudget(context.Context, string) (rewards.BudgetReconciliationReport, error) {
	return rewards.BudgetReconciliationReport{}, nil
}
func (s *stubRepo) GetKillSwitch(context.Context) (rewards.KillSwitchState, error) {
	return rewards.KillSwitchState{Enabled: s.killSwitch}, nil
}
func (s *stubRepo) SetKillSwitch(_ context.Context, enabled bool, actorUserID, reason string) (rewards.KillSwitchState, error) {
	s.killSwitch = enabled
	return rewards.KillSwitchState{Enabled: enabled, UpdatedBy: actorUserID, Reason: reason}, nil
}
func (s *stubRepo) ListAchievements(context.Context, string) ([]rewards.AchievementItem, error) {
	return nil, nil
}
func (s *stubRepo) UnlockMatchingAchievements(context.Context, string, string, string, int64) error {
	return nil
}

func TestKillSwitchRequiresReasonAndPersistsViaRepo(t *testing.T) {
	repo := &stubRepo{killSwitch: true}
	svc := NewService(repo)

	if _, err := svc.SetNewGrantsEnabled(context.Background(), false, "admin-1", "   "); !errors.Is(err, rewards.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput when kill switch reason is empty, got %v", err)
	}
	st, err := svc.SetNewGrantsEnabled(context.Background(), false, "admin-1", "maintenance window")
	if err != nil || st.Enabled || repo.killSwitch {
		t.Fatalf("expected persisted kill switch disabled, err=%v st=%+v", err, st)
	}
	enabled, err := svc.NewGrantsEnabled(context.Background())
	if err != nil || enabled {
		t.Fatalf("expected NewGrantsEnabled=false from repo, got enabled=%v err=%v", enabled, err)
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

func TestExplicitRuleCodeCannotBypassEligibilityOrEventType(t *testing.T) {
	repo := &stubRepo{killSwitch: true}
	svc := NewService(repo)

	// 1. Mismatched RuleCode on LessonQualified
	if _, err := svc.ProcessVerifiedEducationalEvent(context.Background(), rewards.EducationalEventInput{
		UserID:    "u-1",
		EventType: "LessonQualified",
		EventID:   "ev-1",
		RuleCode:  "skill_mastered",
	}); !errors.Is(err, rewards.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for mismatched RuleCode, got %v", err)
	}
	if repo.grantCalled {
		t.Fatal("repo must not be called on mismatched RuleCode")
	}

	// 2. SkillMasteryChanged without transition to mastered (e.g., mastered -> mastered or developing -> developing)
	if _, err := svc.ProcessVerifiedEducationalEvent(context.Background(), rewards.EducationalEventInput{
		UserID:         "u-1",
		EventType:      "SkillMasteryChanged",
		EventID:        "ev-2",
		RuleCode:       "skill_mastered",
		PreviousStatus: "mastered",
		NewStatus:      "mastered",
	}); err != nil || repo.grantCalled {
		t.Fatalf("expected no-op without grant on non-transition mastery event, err=%v grantCalled=%v", err, repo.grantCalled)
	}

	// 3. AttemptFinalized with explicit attempt_finalized_90 RuleCode but < 90% accuracy
	low := 80
	if _, err := svc.ProcessVerifiedEducationalEvent(context.Background(), rewards.EducationalEventInput{
		UserID:      "u-1",
		EventType:   "AttemptFinalized",
		EventID:     "ev-3",
		RuleCode:    "attempt_finalized_90",
		AccuracyPct: &low,
	}); err != nil || repo.grantCalled {
		t.Fatalf("expected no-op without grant on <90%% accuracy even with explicit RuleCode, err=%v grantCalled=%v", err, repo.grantCalled)
	}

	// 4. AttemptFinalized with out-of-range accuracy
	over := 120
	if _, err := svc.ProcessVerifiedEducationalEvent(context.Background(), rewards.EducationalEventInput{
		UserID:      "u-1",
		EventType:   "AttemptFinalized",
		EventID:     "ev-4",
		AccuracyPct: &over,
	}); !errors.Is(err, rewards.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for >100%% accuracy, got %v", err)
	}
}
