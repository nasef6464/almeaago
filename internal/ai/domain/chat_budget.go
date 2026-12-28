package domain

import (
	"errors"
	"time"
)

// ErrChatBudget is returned without dispatch when the durable daily quota is full.
var ErrChatBudget = errors.New("ai chat daily budget exhausted")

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
