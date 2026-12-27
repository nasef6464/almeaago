package application

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

var (
	ErrGenerationBudget     = ai.ErrGenerationBudget
	ErrGenerationPending    = errors.New("ai generation request already dispatched")
	ErrGenerationUncertain  = errors.New("ai generation outcome uncertain")
	ErrGenerationOutput     = errors.New("ai generation result invalid")
	ErrGenerationAttachment = errors.New("selected provider does not support generation attachments")
	ErrGenerationBusy       = errors.New("generation credential claims busy before dispatch")
)

type GenerationRequestStore interface {
	FindGeneration(context.Context, ai.GenerationRequest, time.Time) (ai.GenerationRecord, error)
	ReserveGeneration(context.Context, ai.GenerationReservation) (bool, ai.GenerationRecord, error)
	FinishGeneration(context.Context, ai.GenerationFinish) error
}

var generationKeyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

func assessmentGenerationIdentity(actorID string, input ai.GenerateAssessmentInput, prompt string) (ai.GenerationRequest, error) {
	// Only a hash of the exact source bytes is retained; never store the uploaded file or prompt.
	mime, mediaHash := "", ""
	if input.Media != nil {
		raw, err := base64.StdEncoding.DecodeString(input.Media.Data)
		if err != nil || len(raw) == 0 || len(raw) > 10<<20 {
			return ai.GenerationRequest{}, ErrInvalidInput
		}
		sum := sha256.Sum256(raw)
		mediaHash = hex.EncodeToString(sum[:])
		mime = strings.ToLower(strings.TrimSpace(input.Media.MimeType))
	}
	canonical, err := json.Marshal([]string{"assessment_generation.v1", strings.ToLower(strings.TrimSpace(input.PathID)), strings.ToLower(strings.TrimSpace(input.SubjectID)), prompt, mime, mediaHash})
	if err != nil {
		return ai.GenerationRequest{}, err
	}
	sum := sha256.Sum256(canonical)
	fp := hex.EncodeToString(sum[:])
	key := strings.TrimSpace(input.RequestID)
	if key == "" {
		return ai.GenerationRequest{ActorID: actorID, Key: "legacy-" + fp, Fingerprint: fp, Legacy: true}, nil
	}
	if !generationKeyPattern.MatchString(key) {
		return ai.GenerationRequest{}, ErrInvalidInput
	}
	return ai.GenerationRequest{ActorID: actorID, Key: "client-" + key, Fingerprint: fp}, nil
}

func replayGeneration(record ai.GenerationRecord, fingerprint string) (ai.GenerateAssessmentResult, error) {
	if record.Fingerprint != fingerprint {
		return ai.GenerateAssessmentResult{}, ErrConflict
	}
	switch record.Status {
	case "completed":
		if record.Result != nil {
			return *record.Result, nil
		}
		return ai.GenerateAssessmentResult{}, ErrGenerationUncertain
	case "not_dispatched":
		return ai.GenerateAssessmentResult{}, ErrGenerationBusy
	case "invalid_output":
		return ai.GenerateAssessmentResult{}, ErrGenerationOutput
	case "dispatched":
		return ai.GenerateAssessmentResult{}, ErrGenerationPending
	default:
		return ai.GenerateAssessmentResult{}, ErrGenerationUncertain
	}
}
