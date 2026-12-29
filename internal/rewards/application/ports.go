package application

import (
	"context"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// The rewards repository port is split by capability so a future consumer can
// depend on only the operations it uses. Repository remains the composite used
// by the existing service and keeps all current implementations compatible.

type AccountStore interface {
	EnsureAccount(ctx context.Context, subjectType rewards.SubjectType, subjectID string) (rewards.Account, error)
	GetAccountSummary(ctx context.Context, subjectType rewards.SubjectType, subjectID string, limit int) (rewards.AccountSummary, error)
}

type CampaignStore interface {
	AdminActivity(ctx context.Context) (rewards.AdminActivity, error)
	ListCampaigns(ctx context.Context) ([]rewards.Campaign, error)
	CreateCampaignWithBudget(ctx context.Context, in CreateCampaignInput) (rewards.Campaign, rewards.Budget, error)
	CreateRule(ctx context.Context, in CreateRuleInput) (rewards.Rule, error)
}

type LedgerStore interface {
	RecordEventGrant(ctx context.Context, in GrantEventInput) (GrantEventResult, error)
	ReserveSpend(ctx context.Context, in ReserveSpendInput) (ReserveSpendResult, error)
	ConfirmRedemption(ctx context.Context, redemptionID, idempotencyKey, actorUserID string) (rewards.Redemption, error)
	ReleaseRedemption(ctx context.Context, redemptionID, idempotencyKey, reason, actorUserID string) (rewards.Redemption, error)
	ReverseEntry(ctx context.Context, entryID, idempotencyKey, reason, actorUserID string) (rewards.LedgerEntry, error)
	RecordAdjustment(ctx context.Context, in AdjustmentInput) (rewards.LedgerEntry, error)
	ReconcileAccount(ctx context.Context, accountID string) (rewards.ReconciliationReport, error)
	ReconcileBudgets(ctx context.Context) ([]rewards.BudgetReconciliationReport, error)
	ReconcileBudget(ctx context.Context, budgetID string) (rewards.BudgetReconciliationReport, error)
}

type KillSwitchStore interface {
	GetKillSwitch(ctx context.Context) (rewards.KillSwitchState, error)
	SetKillSwitch(ctx context.Context, enabled bool, actorUserID, reason string) (rewards.KillSwitchState, error)
}

type AchievementStore interface {
	ListAchievements(ctx context.Context, userID string) ([]rewards.AchievementItem, error)
	UnlockMatchingAchievements(ctx context.Context, accountID, ruleCode, sourceEventID string, xpBalance int64) error
}

type AppealStore interface {
	ListAppeals(ctx context.Context, ownerID, before string, pending bool) ([]rewards.Appeal, error)
	SubmitAppeal(ctx context.Context, actorID, entryID, reason string) error
	ReplyAppeal(ctx context.Context, actorID, appealID, reply string) error
}

type BudgetApprovalStore interface {
	PendingBudgets(ctx context.Context, actorID string) ([]rewards.ReviewBudget, error)
	ApproveBudget(ctx context.Context, actorID, budgetID string, revision int, apCap int64) error
}

type Repository interface {
	NominationStore
	BudgetApprovalStore
	AppealStore
	AccountStore
	CampaignStore
	LedgerStore
	KillSwitchStore
	AchievementStore
}
