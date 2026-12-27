package domain

import (
	"errors"
	"time"
)

var ErrGenerationBudget = errors.New("ai generation daily budget exhausted")

type GenerationRequest struct {
	ActorID     string
	Key         string
	Fingerprint string
	Legacy      bool
}

type GenerationReservation struct {
	GenerationRequest
	Provider       Provider
	Model          string
	Day            time.Time
	GlobalLimit    int
	UserLimit      int
	RetentionUntil time.Time
}

type GenerationRecord struct {
	Fingerprint string
	Status      string
	Result      *GenerateAssessmentResult
}

type GenerationFinish struct {
	GenerationRequest
	Status          string
	Result          *GenerateAssessmentResult
	ResponseExpires time.Time
	Usage           ProviderUsage
	LatencyMS       int
	ResponseLength  int
}
