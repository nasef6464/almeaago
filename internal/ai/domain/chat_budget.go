package domain

import (
	"errors"
	"time"
)

// ErrChatBudget is returned without dispatch when the durable daily quota is full.
var ErrProviderBudget = errors.New("ai provider daily budget exhausted")
var ErrChatBudget = ErrProviderBudget

type BudgetCapability string

const (
	BudgetTutorChat      BudgetCapability = "tutor_chat"
	BudgetQuestionTutor  BudgetCapability = "question_tutor"
	BudgetAdminCopilot   BudgetCapability = "admin_copilot"
	BudgetProviderHealth BudgetCapability = "provider_health"
)

type ProviderBudgetReservation struct {
	Capability             BudgetCapability
	UserID                 string
	GlobalLimit, UserLimit int
	RetentionUntil         time.Time
	QuestionID             string
	QuestionVersion        int
	ReviewCardID           string
}
type ProviderBudgetFinish struct {
	Capability                BudgetCapability
	InteractionID             string
	Dispatched                bool
	Provider                  Provider
	Model                     string
	Status                    InteractionStatus
	Usage                     ProviderUsage
	LatencyMS, ResponseLength int
	ErrorCategory             string
}

type ChatBudgetReservation struct {
	UserID         string
	GlobalLimit    int
	UserLimit      int
	RetentionUntil time.Time
}

type ChatBudgetFinish struct {
	InteractionID  string
	Dispatched     bool
	Provider       Provider
	Model          string
	Status         InteractionStatus
	Usage          ProviderUsage
	LatencyMS      int
	ResponseLength int
}
