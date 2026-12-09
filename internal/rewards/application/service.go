package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type GrantEventInput struct {
	SubjectType    rewards.SubjectType
	SubjectID      string
	RuleCode       string
	RuleVersion    int
	BudgetID       string
	SourceEvent    string
	SourceEventID  string
	IdempotencyKey string
	Reason         string
	Metadata       map[string]any
	ActorUserID    string
}

type GrantEventResult struct {
	Account      rewards.Account       `json:"account"`
	Entries      []rewards.LedgerEntry `json:"entries"`
	Deduplicated bool                  `json:"deduplicated"`
}

type ReserveSpendInput struct {
	SubjectType    rewards.SubjectType
	SubjectID      string
	APAmount       int64
	TargetKind     string
	TargetID       string
	IdempotencyKey string
	Reason         string
	ActorUserID    string
}

type ReserveSpendResult struct {
	Account      rewards.Account    `json:"account"`
	Redemption   rewards.Redemption `json:"redemption"`
	Deduplicated bool               `json:"deduplicated"`
}

type AdjustmentInput struct {
	SubjectType    rewards.SubjectType
	SubjectID      string
	Currency       rewards.Currency
	SignedDelta    int64
	FundingSource  rewards.FundingSource
	IdempotencyKey string
	Reason         string
	ActorUserID    string
}

type CreateCampaignInput struct {
	Code          string
	Title         string
	ScopeType     string
	SchoolID      string
	Status        rewards.CampaignStatus
	FundingSource rewards.FundingSource
	APCap         int64
	ActorUserID   string
}

type CreateRuleInput struct {
	Code         string
	Version      int
	CampaignID   string
	EventType    string
	XPAmount     int
	APAmount     int
	PerUserLimit *int
	Status       rewards.RuleStatus
	Conditions   map[string]any
	ActorUserID  string
}

type Repository interface {
	EnsureAccount(ctx context.Context, subjectType rewards.SubjectType, subjectID string) (rewards.Account, error)
	GetAccountSummary(ctx context.Context, subjectType rewards.SubjectType, subjectID string, limit int) (rewards.AccountSummary, error)
	ListCampaigns(ctx context.Context) ([]rewards.Campaign, error)
	CreateCampaignWithBudget(ctx context.Context, in CreateCampaignInput) (rewards.Campaign, rewards.Budget, error)
	CreateRule(ctx context.Context, in CreateRuleInput) (rewards.Rule, error)
	RecordEventGrant(ctx context.Context, in GrantEventInput) (GrantEventResult, error)
	ReserveSpend(ctx context.Context, in ReserveSpendInput) (ReserveSpendResult, error)
	ConfirmRedemption(ctx context.Context, redemptionID, idempotencyKey, actorUserID string) (rewards.Redemption, error)
	ReleaseRedemption(ctx context.Context, redemptionID, idempotencyKey, reason, actorUserID string) (rewards.Redemption, error)
	ReverseEntry(ctx context.Context, entryID, idempotencyKey, reason, actorUserID string) (rewards.LedgerEntry, error)
	RecordAdjustment(ctx context.Context, in AdjustmentInput) (rewards.LedgerEntry, error)
	ReconcileAccount(ctx context.Context, accountID string) (rewards.ReconciliationReport, error)
	ReconcileBudget(ctx context.Context, budgetID string) (rewards.BudgetReconciliationReport, error)
	GetKillSwitch(ctx context.Context) (rewards.KillSwitchState, error)
	SetKillSwitch(ctx context.Context, enabled bool, actorUserID, reason string) (rewards.KillSwitchState, error)
	ListAchievements(ctx context.Context, userID string) ([]rewards.AchievementItem, error)
	UnlockMatchingAchievements(ctx context.Context, accountID, ruleCode, sourceEventID string, xpBalance int64) error
}

type Service struct {
	repo                 Repository
	beforeOutboxDispatch func(context.Context, rewards.EducationalEventInput) error
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) SetBeforeOutboxDispatchHook(fn func(context.Context, rewards.EducationalEventInput) error) {
	s.beforeOutboxDispatch = fn
}

func (s *Service) GetKillSwitch(ctx context.Context) (rewards.KillSwitchState, error) {
	return s.repo.GetKillSwitch(ctx)
}

func (s *Service) SetNewGrantsEnabled(ctx context.Context, enabled bool, actorUserID, reason string) (rewards.KillSwitchState, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return rewards.KillSwitchState{}, rewards.ErrInvalidInput
	}
	return s.repo.SetKillSwitch(ctx, enabled, strings.TrimSpace(actorUserID), reason)
}

func (s *Service) NewGrantsEnabled(ctx context.Context) (bool, error) {
	st, err := s.repo.GetKillSwitch(ctx)
	if err != nil {
		return false, err
	}
	return st.Enabled, nil
}

func (s *Service) GetMyAccountSummary(ctx context.Context, actor identity.User, limit int) (rewards.AccountSummary, error) {
	if actor.ID == "" {
		return rewards.AccountSummary{}, rewards.ErrInvalidInput
	}
	if limit <= 0 || limit > 100 {
		limit = 25
	}
	return s.repo.GetAccountSummary(ctx, rewards.SubjectUser, actor.ID, limit)
}

func (s *Service) ListCampaigns(ctx context.Context) ([]rewards.Campaign, error) {
	return s.repo.ListCampaigns(ctx)
}

func (s *Service) CreateCampaignWithBudget(ctx context.Context, in CreateCampaignInput) (rewards.Campaign, rewards.Budget, error) {
	in.Code = strings.TrimSpace(in.Code)
	in.Title = strings.TrimSpace(in.Title)
	in.ScopeType = strings.TrimSpace(in.ScopeType)
	if in.ScopeType == "" {
		in.ScopeType = "platform"
	}
	if in.Status == "" {
		in.Status = rewards.CampaignDraft
	}
	if in.FundingSource == "" {
		in.FundingSource = rewards.FundingPlatform
	}
	if in.Code == "" || in.Title == "" || in.APCap < 0 || !rewards.ValidFundingSource(in.FundingSource) {
		return rewards.Campaign{}, rewards.Budget{}, rewards.ErrInvalidInput
	}
	if in.ScopeType == "school" && strings.TrimSpace(in.SchoolID) == "" {
		return rewards.Campaign{}, rewards.Budget{}, rewards.ErrInvalidInput
	}
	return s.repo.CreateCampaignWithBudget(ctx, in)
}

func (s *Service) CreateRule(ctx context.Context, in CreateRuleInput) (rewards.Rule, error) {
	in.Code = strings.TrimSpace(in.Code)
	in.EventType = strings.TrimSpace(in.EventType)
	if in.Version <= 0 {
		in.Version = 1
	}
	if in.Status == "" {
		in.Status = rewards.RuleDraft
	}
	if in.Code == "" || in.EventType == "" || in.XPAmount < 0 || in.APAmount < 0 || (in.XPAmount == 0 && in.APAmount == 0) {
		return rewards.Rule{}, rewards.ErrInvalidInput
	}
	if in.PerUserLimit != nil && *in.PerUserLimit <= 0 {
		return rewards.Rule{}, rewards.ErrInvalidInput
	}
	return s.repo.CreateRule(ctx, in)
}

func (s *Service) RecordEventGrant(ctx context.Context, in GrantEventInput) (GrantEventResult, error) {
	in.SubjectID = strings.TrimSpace(in.SubjectID)
	in.RuleCode = strings.TrimSpace(in.RuleCode)
	in.SourceEvent = strings.TrimSpace(in.SourceEvent)
	in.SourceEventID = strings.TrimSpace(in.SourceEventID)
	in.IdempotencyKey = strings.TrimSpace(in.IdempotencyKey)
	if !rewards.ValidSubjectType(in.SubjectType) || in.SubjectID == "" || in.RuleCode == "" || in.SourceEvent == "" || in.SourceEventID == "" || in.IdempotencyKey == "" {
		return GrantEventResult{}, rewards.ErrInvalidInput
	}
	return s.repo.RecordEventGrant(ctx, in)
}

func (s *Service) ReserveSpend(ctx context.Context, in ReserveSpendInput) (ReserveSpendResult, error) {
	in.SubjectID = strings.TrimSpace(in.SubjectID)
	in.TargetKind = strings.TrimSpace(in.TargetKind)
	in.TargetID = strings.TrimSpace(in.TargetID)
	in.IdempotencyKey = strings.TrimSpace(in.IdempotencyKey)
	if !rewards.ValidSubjectType(in.SubjectType) || in.SubjectID == "" || in.APAmount <= 0 || in.TargetKind == "" || in.TargetID == "" || in.IdempotencyKey == "" {
		return ReserveSpendResult{}, rewards.ErrInvalidInput
	}
	return s.repo.ReserveSpend(ctx, in)
}

func (s *Service) ConfirmRedemption(ctx context.Context, redemptionID, idempotencyKey, actorUserID string) (rewards.Redemption, error) {
	if strings.TrimSpace(redemptionID) == "" || strings.TrimSpace(idempotencyKey) == "" {
		return rewards.Redemption{}, rewards.ErrInvalidInput
	}
	return s.repo.ConfirmRedemption(ctx, strings.TrimSpace(redemptionID), strings.TrimSpace(idempotencyKey), strings.TrimSpace(actorUserID))
}

func (s *Service) ReleaseRedemption(ctx context.Context, redemptionID, idempotencyKey, reason, actorUserID string) (rewards.Redemption, error) {
	if strings.TrimSpace(redemptionID) == "" || strings.TrimSpace(idempotencyKey) == "" {
		return rewards.Redemption{}, rewards.ErrInvalidInput
	}
	return s.repo.ReleaseRedemption(ctx, strings.TrimSpace(redemptionID), strings.TrimSpace(idempotencyKey), strings.TrimSpace(reason), strings.TrimSpace(actorUserID))
}

func (s *Service) ReverseEntry(ctx context.Context, entryID, idempotencyKey, reason, actorUserID string) (rewards.LedgerEntry, error) {
	if strings.TrimSpace(entryID) == "" || strings.TrimSpace(idempotencyKey) == "" || strings.TrimSpace(reason) == "" {
		return rewards.LedgerEntry{}, rewards.ErrInvalidInput
	}
	return s.repo.ReverseEntry(ctx, strings.TrimSpace(entryID), strings.TrimSpace(idempotencyKey), strings.TrimSpace(reason), strings.TrimSpace(actorUserID))
}

func (s *Service) RecordAdjustment(ctx context.Context, in AdjustmentInput) (rewards.LedgerEntry, error) {
	in.SubjectID = strings.TrimSpace(in.SubjectID)
	in.IdempotencyKey = strings.TrimSpace(in.IdempotencyKey)
	in.Reason = strings.TrimSpace(in.Reason)
	if in.FundingSource == "" {
		in.FundingSource = rewards.FundingPlatform
	}
	if !rewards.ValidSubjectType(in.SubjectType) || in.SubjectID == "" || !rewards.ValidCurrency(in.Currency) || in.SignedDelta == 0 || in.IdempotencyKey == "" || in.Reason == "" || !rewards.ValidFundingSource(in.FundingSource) {
		return rewards.LedgerEntry{}, rewards.ErrInvalidInput
	}
	return s.repo.RecordAdjustment(ctx, in)
}

func (s *Service) ReconcileAccount(ctx context.Context, accountID string) (rewards.ReconciliationReport, error) {
	if strings.TrimSpace(accountID) == "" {
		return rewards.ReconciliationReport{}, rewards.ErrInvalidInput
	}
	return s.repo.ReconcileAccount(ctx, strings.TrimSpace(accountID))
}

func (s *Service) ReconcileBudget(ctx context.Context, budgetID string) (rewards.BudgetReconciliationReport, error) {
	if strings.TrimSpace(budgetID) == "" {
		return rewards.BudgetReconciliationReport{}, rewards.ErrInvalidInput
	}
	return s.repo.ReconcileBudget(ctx, strings.TrimSpace(budgetID))
}

func (s *Service) ListAchievements(ctx context.Context, actor identity.User) ([]rewards.AchievementItem, error) {
	if actor.ID == "" {
		return nil, rewards.ErrInvalidInput
	}
	return s.repo.ListAchievements(ctx, actor.ID)
}

// ProcessVerifiedEducationalEvent maps verified learning/assessment events to
// active XP rules idempotently and unlocks eligible achievement badges atomically
// inside RecordEventGrant's transaction. Explicit RuleCode cannot bypass event
// type matching or eligibility checks.
func (s *Service) ProcessVerifiedEducationalEvent(ctx context.Context, in rewards.EducationalEventInput) (GrantEventResult, error) {
	in.UserID = strings.TrimSpace(in.UserID)
	in.EventType = strings.TrimSpace(in.EventType)
	in.EventID = strings.TrimSpace(in.EventID)
	in.RuleCode = strings.TrimSpace(in.RuleCode)
	in.PreviousStatus = strings.TrimSpace(in.PreviousStatus)
	in.NewStatus = strings.TrimSpace(in.NewStatus)
	if in.UserID == "" || in.EventType == "" || in.EventID == "" {
		return GrantEventResult{}, rewards.ErrInvalidInput
	}
	var expectedRule string
	switch in.EventType {
	case "LessonQualified":
		expectedRule = "lesson_qualified"
	case "SkillMasteryChanged":
		expectedRule = "skill_mastered"
		if in.NewStatus != "mastered" || in.PreviousStatus == "mastered" {
			return GrantEventResult{}, nil
		}
	case "AttemptFinalized":
		expectedRule = "attempt_finalized_90"
		if in.AccuracyPct == nil || *in.AccuracyPct < 0 || *in.AccuracyPct > 100 {
			return GrantEventResult{}, rewards.ErrInvalidInput
		}
		if *in.AccuracyPct < 90 {
			return GrantEventResult{}, nil
		}
	default:
		return GrantEventResult{}, nil
	}
	if in.RuleCode != "" && in.RuleCode != expectedRule {
		return GrantEventResult{}, rewards.ErrInvalidInput
	}
	in.RuleCode = expectedRule

	return s.RecordEventGrant(ctx, GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      in.UserID,
		RuleCode:       in.RuleCode,
		SourceEvent:    in.EventType,
		SourceEventID:  in.EventID,
		IdempotencyKey: "edu:" + in.EventType + ":" + in.EventID,
		Reason:         in.EventType,
		Metadata:       in.Metadata,
	})
}
