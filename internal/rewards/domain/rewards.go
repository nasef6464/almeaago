package domain

import (
	"errors"
	"time"
)

var (
	ErrNominationForbidden = errors.New("school nomination not permitted")
	ErrNotFound            = errors.New("rewards record not found")
	ErrReviewForbidden     = errors.New("budget review not permitted")
	ErrConflict            = errors.New("rewards state conflict")
	ErrInsufficientBalance = errors.New("insufficient AP balance")
	ErrBudgetExhausted     = errors.New("reward budget exhausted")
	ErrRuleInactive        = errors.New("reward rule or campaign is inactive")
	ErrKillSwitchActive    = errors.New("new reward grants are paused by kill switch")
	ErrAlreadyReversed     = errors.New("ledger entry already reversed")
	ErrPerUserLimitReached = errors.New("per-user reward rule limit reached")
	ErrInvalidInput        = errors.New("invalid rewards input")
	ErrIdempotencyMismatch = errors.New("idempotency key reused with different account or payload")
)

type SubjectType string
type Currency string
type EntryType string
type FundingSource string
type CampaignStatus string
type RuleStatus string
type RedemptionStatus string
type LevelCode string

const (
	SubjectUser   SubjectType = "user"
	SubjectSchool SubjectType = "school"

	CurrencyXP Currency = "xp"
	CurrencyAP Currency = "ap"

	EntryGrant      EntryType = "grant"
	EntryReserve    EntryType = "reserve"
	EntryRelease    EntryType = "release"
	EntrySpend      EntryType = "spend"
	EntryExpire     EntryType = "expire"
	EntryReversal   EntryType = "reversal"
	EntryAdjustment EntryType = "adjustment"

	FundingPlatform  FundingSource = "platform"
	FundingSchool    FundingSource = "school"
	FundingPromo     FundingSource = "promo"
	FundingEducation FundingSource = "education"

	CampaignDraft  CampaignStatus = "draft"
	CampaignActive CampaignStatus = "active"
	CampaignPaused CampaignStatus = "paused"
	CampaignEnded  CampaignStatus = "ended"

	RuleDraft    RuleStatus = "draft"
	RuleActive   RuleStatus = "active"
	RuleArchived RuleStatus = "archived"

	RedemptionReserved  RedemptionStatus = "reserved"
	RedemptionFulfilled RedemptionStatus = "fulfilled"
	RedemptionReleased  RedemptionStatus = "released"
	RedemptionFailed    RedemptionStatus = "failed"

	LevelBronze   LevelCode = "bronze"
	LevelSilver   LevelCode = "silver"
	LevelGold     LevelCode = "gold"
	LevelPlatinum LevelCode = "platinum"
	LevelDiamond  LevelCode = "diamond"
	LevelElite    LevelCode = "elite"
)

func ValidSubjectType(v SubjectType) bool { return v == SubjectUser || v == SubjectSchool }
func ValidCurrency(v Currency) bool       { return v == CurrencyXP || v == CurrencyAP }
func ValidEntryType(v EntryType) bool {
	return v == EntryGrant || v == EntryReserve || v == EntryRelease || v == EntrySpend || v == EntryExpire || v == EntryReversal || v == EntryAdjustment
}
func ValidFundingSource(v FundingSource) bool {
	return v == FundingPlatform || v == FundingSchool || v == FundingPromo || v == FundingEducation
}

// LevelForXP derives the elite tier from total XP according to Doc 22 §2 examples.
func LevelForXP(xp int64) LevelCode {
	switch {
	case xp >= 30000:
		return LevelElite
	case xp >= 15000:
		return LevelDiamond
	case xp >= 7500:
		return LevelPlatinum
	case xp >= 3000:
		return LevelGold
	case xp >= 1000:
		return LevelSilver
	default:
		return LevelBronze
	}
}

type Account struct {
	ID          string      `json:"id"`
	SubjectType SubjectType `json:"subjectType"`
	UserID      string      `json:"userId,omitempty"`
	SchoolID    string      `json:"schoolId,omitempty"`
	XPBalance   int64       `json:"xpBalance"`
	APAvailable int64       `json:"apAvailable"`
	APPending   int64       `json:"apPending"`
	APReserved  int64       `json:"apReserved"`
	APSpent     int64       `json:"apSpent"`
	APExpired   int64       `json:"apExpired"`
	APReversed  int64       `json:"apReversed"`
	LevelCode   LevelCode   `json:"levelCode"`
	CreatedAt   time.Time   `json:"createdAt"`
	UpdatedAt   time.Time   `json:"updatedAt"`
}

type Campaign struct {
	ID        string         `json:"id"`
	Code      string         `json:"code"`
	Title     string         `json:"title"`
	ScopeType string         `json:"scopeType"`
	SchoolID  string         `json:"schoolId,omitempty"`
	Status    CampaignStatus `json:"status"`
	StartsAt  *time.Time     `json:"startsAt,omitempty"`
	EndsAt    *time.Time     `json:"endsAt,omitempty"`
	CreatedBy string         `json:"createdBy,omitempty"`
	CreatedAt time.Time      `json:"createdAt"`
	UpdatedAt time.Time      `json:"updatedAt"`
}

type Budget struct {
	ID            string        `json:"id"`
	CampaignID    string        `json:"campaignId"`
	FundingSource FundingSource `json:"fundingSource"`
	SchoolID      string        `json:"schoolId,omitempty"`
	APCap         int64         `json:"apCap"`
	APReserved    int64         `json:"apReserved"`
	APSpent       int64         `json:"apSpent"`
	Revision      int           `json:"revision"`
	CreatedAt     time.Time     `json:"createdAt"`
	UpdatedAt     time.Time     `json:"updatedAt"`
	ApprovedAt    *time.Time    `json:"approvedAt,omitempty"`
}

type Rule struct {
	ID           string         `json:"id"`
	Code         string         `json:"code"`
	Version      int            `json:"version"`
	CampaignID   string         `json:"campaignId,omitempty"`
	EventType    string         `json:"eventType"`
	XPAmount     int            `json:"xpAmount"`
	APAmount     int            `json:"apAmount"`
	PerUserLimit *int           `json:"perUserLimit,omitempty"`
	Status       RuleStatus     `json:"status"`
	Conditions   map[string]any `json:"conditions,omitempty"`
	CreatedBy    string         `json:"createdBy,omitempty"`
	CreatedAt    time.Time      `json:"createdAt"`
}

type LedgerEntry struct {
	ID               string         `json:"id"`
	AccountID        string         `json:"accountId"`
	Currency         Currency       `json:"currency"`
	EntryType        EntryType      `json:"entryType"`
	Amount           int64          `json:"amount"`
	SignedDelta      int64          `json:"signedDelta"`
	FundingSource    FundingSource  `json:"fundingSource"`
	CampaignID       string         `json:"campaignId,omitempty"`
	BudgetID         string         `json:"budgetId,omitempty"`
	RuleID           string         `json:"ruleId,omitempty"`
	RuleVersion      *int           `json:"ruleVersion,omitempty"`
	SourceEventType  string         `json:"sourceEventType"`
	SourceEventID    string         `json:"sourceEventId"`
	IdempotencyKey   string         `json:"idempotencyKey"`
	ReferenceEntryID string         `json:"referenceEntryId,omitempty"`
	Reason           string         `json:"reason,omitempty"`
	Metadata         map[string]any `json:"metadata,omitempty"`
	CreatedBy        string         `json:"createdBy,omitempty"`
	CreatedAt        time.Time      `json:"createdAt"`
}

type Redemption struct {
	ID              string           `json:"id"`
	AccountID       string           `json:"accountId"`
	APAmount        int64            `json:"apAmount"`
	Status          RedemptionStatus `json:"status"`
	IdempotencyKey  string           `json:"idempotencyKey"`
	TargetKind      string           `json:"targetKind"`
	TargetID        string           `json:"targetId"`
	ReserveEntryID  string           `json:"reserveEntryId,omitempty"`
	FinalizeEntryID string           `json:"finalizeEntryID,omitempty"`
	FailureReason   string           `json:"failureReason,omitempty"`
	CreatedAt       time.Time        `json:"createdAt"`
	UpdatedAt       time.Time        `json:"updatedAt"`
}

// ReviewBudget contains only the platform draft fields needed for a financial decision.
type ReviewBudget struct {
	BudgetID string `json:"budgetId"`
	Code     string `json:"code"`
	Title    string `json:"title"`
	Revision int    `json:"revision"`
	APCap    int64  `json:"apCap"`
}

type AccountSummary struct {
	CanReviewBudgets bool          `json:"canReviewBudgets,omitempty"`
	Account          Account       `json:"account"`
	Entries          []LedgerEntry `json:"entries"`
}

type ReconciliationReport struct {
	AccountID              string `json:"accountId"`
	AccountXPCached        int64  `json:"accountXpCached"`
	LedgerXPSum            int64  `json:"ledgerXpSum"`
	AccountAPNet           int64  `json:"accountApNet"`
	LedgerAPSum            int64  `json:"ledgerApSum"`
	AccountAPReserved      int64  `json:"accountApReserved"`
	RedemptionReservedSum  int64  `json:"redemptionReservedSum"`
	AccountAPSpent         int64  `json:"accountApSpent"`
	RedemptionFulfilledSum int64  `json:"redemptionFulfilledSum"`
	AccountAPReversed      int64  `json:"accountApReversed"`
	LedgerReversedSum      int64  `json:"ledgerReversedSum"`
	Consistent             bool   `json:"consistent"`
}

type BudgetReconciliationReport struct {
	BudgetID         string `json:"budgetId"`
	BudgetAPReserved int64  `json:"budgetApReserved"`
	BudgetAPCap      int64  `json:"budgetApCap"`
	BudgetAPSpent    int64  `json:"budgetApSpent"`
	LedgerGrantedAP  int64  `json:"ledgerGrantedAp"`
	WithinCap        bool   `json:"withinCap"`
	Consistent       bool   `json:"consistent"`
}

type KillSwitchState struct {
	Enabled   bool      `json:"enabled"`
	Reason    string    `json:"reason,omitempty"`
	UpdatedBy string    `json:"updatedBy,omitempty"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type AchievementItem struct {
	ID          string     `json:"id"`
	Code        string     `json:"code"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	BadgeIcon   string     `json:"badgeIcon"`
	RuleCode    string     `json:"ruleCode,omitempty"`
	MinXP       int64      `json:"minXp"`
	Unlocked    bool       `json:"unlocked"`
	UnlockedAt  *time.Time `json:"unlockedAt,omitempty"`
}

type EducationalEventInput struct {
	UserID         string
	EventType      string
	EventID        string
	RuleCode       string
	AccuracyPct    *int
	PreviousStatus string
	NewStatus      string
	Metadata       map[string]any
}
