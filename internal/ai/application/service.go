package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

var (
	ErrForbidden    = errors.New("ai operation forbidden")
	ErrInvalidInput = errors.New("invalid ai input")
	ErrUnavailable  = errors.New("ai provider unavailable")
	ErrNotFound     = ai.ErrNotFound
	ErrConflict     = ai.ErrConflict
)

const (
	PromptVersionQuestionTutor = "question_tutor.v1"
	PromptVersionAdminCopilot  = "admin_copilot.v1"
	CapabilityQuestionTutor    = "question_tutor"
	CapabilityAdminCopilot     = "admin_copilot"
)

type LearningReader interface {
	GetReviewCard(context.Context, string, string) (learning.ReviewCard, error)
}

type QuestionReader interface {
	ReviewBatch(context.Context, []question.ReviewRef) ([]question.ReviewProjection, error)
}

type ResultReviewReader interface {
	GetResultDetail(context.Context, string, string) (assessment.ResultDetail, error)
}

type OperationsReader interface {
	Readiness(context.Context, identity.User) (operations.Readiness, error)
}

type ProviderClient interface {
	SecretConfigured(ai.Provider) bool
	Call(context.Context, ai.ProviderSetting, string) (ai.ProviderCallResult, error)
	CallMultimodal(context.Context, ai.ProviderSetting, string, *ai.ChatImageData, bool) (ai.ProviderCallResult, error)
}

type Config struct {
	CacheTTL             time.Duration
	InteractionTTL       time.Duration
	CircuitOpenFor       time.Duration
	ProviderChainTimeout time.Duration
	PerMinuteLimit       int
	MaxOutputTokens      int
	GlobalDailyLimit     int
	UserDailyLimit       int
}

type Service struct {
	assessmentGeneratorScope AssessmentGeneratorScope
	repo                     Repository
	learning                 LearningReader
	questions                QuestionReader
	results                  ResultReviewReader
	providers                ProviderClient
	credentialStore          ProviderCredentialStore
	credentialCipher         CredentialCipher
	operations               OperationsReader
	cfg                      Config
	now                      func() time.Time

	mu      sync.Mutex
	flights map[string]*assistFlight
}

func (s *Service) SetResultReviewReader(reader ResultReviewReader) { s.results = reader }

type assistFlight struct {
	done chan struct{}
	out  ai.QuestionAssistResult
	err  error
}

// errAssistFlightPanicked is returned to callers that joined a shared
// generation whose leader panicked.
var errAssistFlightPanicked = errors.New("ai question assist generation panicked")

func NewService(
	repo Repository,
	learningReader LearningReader,
	questionReader QuestionReader,
	providers ProviderClient,
	cfg Config,
) *Service {
	if cfg.CacheTTL <= 0 {
		cfg.CacheTTL = 7 * 24 * time.Hour
	}
	if cfg.InteractionTTL <= 0 {
		cfg.InteractionTTL = 30 * 24 * time.Hour
	}
	if cfg.CircuitOpenFor <= 0 {
		cfg.CircuitOpenFor = time.Minute
	}
	if cfg.PerMinuteLimit <= 0 {
		cfg.PerMinuteLimit = 8
	}
	if cfg.MaxOutputTokens <= 0 {
		cfg.MaxOutputTokens = 450
	}
	if cfg.MaxOutputTokens > 2000 {
		cfg.MaxOutputTokens = 2000
	}
	if cfg.GlobalDailyLimit <= 0 {
		cfg.GlobalDailyLimit = 800
	}
	if cfg.UserDailyLimit <= 0 {
		cfg.UserDailyLimit = 80
	}
	return &Service{
		repo:      repo,
		learning:  learningReader,
		questions: questionReader,
		providers: providers,
		cfg:       cfg,
		now:       time.Now,
		flights:   map[string]*assistFlight{},
	}
}

func NewServiceWithOperations(
	repo Repository,
	learningReader LearningReader,
	questionReader QuestionReader,
	providers ProviderClient,
	operationsReader OperationsReader,
	cfg Config,
) *Service {
	service := NewService(repo, learningReader, questionReader, providers, cfg)
	service.operations = operationsReader
	return service
}

func normalizePage(page, limit int) (int, int, error) {
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return 0, 0, ErrInvalidInput
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	return page, limit, nil
}

// Legacy question records can encode their image in the question text itself.
var storyboardLegacyQuestionImage = regexp.MustCompile(`(?i)^https?://.+\.(png|jpg|jpeg|gif|webp|svg)(\?.*)?$|<img\s+[^>]*src=["'][^"']+["']|!\[.*?\]\(https?://[^\s)]+\)`)

func (s *Service) callProviderChain(
	ctx context.Context,
	prompt string,
	onDispatch ...func(),
) (ai.ProviderResponse, error) {
	if s.providers == nil {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	budget := s.cfg.ProviderChainTimeout
	if budget <= 0 {
		budget = 24 * time.Second
	}
	ctx, cancel := context.WithTimeout(ctx, budget)
	defer cancel()
	settings, err := s.repo.ListProviderSettings(ctx)
	if err != nil {
		return ai.ProviderResponse{}, err
	}
	now := s.now().UTC()
	var errorsSeen []string
	for _, setting := range settings {
		if !setting.Enabled || !s.providerReady(ctx, setting.Provider, now) {
			continue
		}
		if setting.Health.OpenUntil != nil && setting.Health.OpenUntil.After(now) {
			errorsSeen = append(errorsSeen, string(setting.Provider)+":circuit_open")
			continue
		}
		if setting.MaxOutputTokens > s.cfg.MaxOutputTokens {
			setting.MaxOutputTokens = s.cfg.MaxOutputTokens
		}
		if ctx.Err() != nil {
			errorsSeen = append(errorsSeen, string(setting.Provider)+":chain_deadline_exceeded")
			break
		}
		result, callErr := s.callProviderWithCredentials(ctx, setting, prompt, nil, false, false, onDispatch...)
		if callErr != nil {
			errorsSeen = append(errorsSeen, string(setting.Provider)+":"+errorCategory(callErr))
			// All claims busy means the provider was never called: ordinary
			// overlap is retryable and must not count against the breaker.
			if !credentialAttemptsUnavailable(callErr) {
				_ = s.recordProviderFailure(ctx, setting, callErr, now)
			}
			if ctx.Err() != nil || !safeProviderRetry(callErr) {
				break
			}
			continue
		}
		if strings.TrimSpace(result.Text) == "" {
			errorsSeen = append(errorsSeen, string(setting.Provider)+":empty_response")
			_ = s.recordProviderFailure(ctx, setting, errors.New("provider_empty_response"), now)
			break
		}
		_ = s.recordProviderSuccess(ctx, setting.Provider, now)
		return ai.ProviderResponse{
			Text:     result.Text,
			Provider: setting.Provider,
			Model:    firstNonEmpty(result.Model, setting.Model),
			Usage:    result.Usage,
		}, nil
	}
	if len(errorsSeen) == 0 {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	return ai.ProviderResponse{}, fmt.Errorf("provider_chain_failed:%s", strings.Join(errorsSeen, "|"))
}

func (s *Service) recordProviderSuccess(ctx context.Context, provider ai.Provider, now time.Time) error {
	recordCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	return s.repo.RecordProviderSuccess(recordCtx, provider, now)
}

func (s *Service) recordProviderFailure(
	ctx context.Context,
	setting ai.ProviderSetting,
	callErr error,
	now time.Time,
) error {
	recordCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	nextFailures := setting.Health.ConsecutiveFailures + 1
	var openUntil *time.Time
	if nextFailures >= 3 {
		value := now.Add(s.cfg.CircuitOpenFor)
		openUntil = &value
	}
	return s.repo.RecordProviderFailure(recordCtx, setting.Provider, errorCategory(callErr), openUntil, now)
}

func (s *Service) recordInteraction(
	ctx context.Context,
	actor identity.User,
	card learning.ReviewCard,
	input ai.QuestionAssistInput,
	out ai.QuestionAssistResult,
	latency int,
	usage ai.ProviderUsage,
	errorName string,
) error {
	status := ai.InteractionSuccess
	if out.UsedFallback {
		status = ai.InteractionFallback
	}
	now := s.now().UTC()
	return s.repo.InsertInteraction(ctx, ai.Interaction{
		UserID:          actor.ID,
		Audience:        "student",
		Endpoint:        "/ai/question-assistant",
		Capability:      CapabilityQuestionTutor,
		Provider:        out.Provider,
		Model:           out.Model,
		Status:          status,
		UsedFallback:    out.UsedFallback,
		CacheHit:        out.CacheHit,
		QuestionID:      card.QuestionID,
		QuestionVersion: card.QuestionVersion,
		ReviewCardID:    card.ID,
		PromptVersion:   out.PromptVersion,
		LatencyMS:       latency,
		InputTokens:     usage.InputTokens,
		OutputTokens:    usage.OutputTokens,
		TotalTokens:     usage.TotalTokens,
		CachedTokens:    usage.CachedTokens,
		UsageEstimated:  usage.Estimated,
		ResponseLength:  len([]rune(out.Text)),
		ErrorCategory:   errorName,
		Metadata: map[string]any{
			"helpLevel":       input.HelpLevel,
			"messageProvided": input.Message != "",
			"billable":        !out.CacheHit && !strings.HasPrefix(errorName, "rate_limited") && !strings.HasPrefix(errorName, "daily_budget_limited"),
		},
		RetentionUntil: timePtr(now.Add(s.cfg.InteractionTTL)),
	})
}

func joinNonEmpty(prefix string, values ...string) string {
	out := []string{prefix}
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value != "" {
			out = append(out, value)
		}
	}
	if len(out) == 1 {
		return ""
	}
	return strings.Join(out, "\n")
}

func buildCacheKey(
	userID string,
	card learning.ReviewCard,
	input ai.QuestionAssistInput,
) string {
	normalizedMessage := strings.Join(strings.Fields(input.Message), " ")
	isDirect := strings.HasPrefix(card.ID, "direct-")

	// Share canonical question-bank explanations across entitled students to eliminate
	// redundant LLM token usage, while keeping untrusted direct-ID & custom chats per-user.
	if !isDirect && input.HelpLevel != ai.HelpFollowUp {
		parts := []string{
			"canonical-q-v3",
			card.QuestionID,
			fmt.Sprint(card.QuestionVersion),
			string(input.HelpLevel),
			normalizedMessage,
			PromptVersionQuestionTutor,
		}
		raw := strings.Join(parts, "|")
		sum := sha256.Sum256([]byte(raw))
		return hex.EncodeToString(sum[:])
	}

	parts := []string{
		userID,
		card.ID,
		card.QuestionID,
		fmt.Sprint(card.QuestionVersion),
		string(input.HelpLevel),
		normalizedMessage,
		PromptVersionQuestionTutor,
	}
	if isDirect {
		// Invalidate legacy direct-ID cache entries, which may contain trusted
		// material, and distinguish different free-form questions for this user.
		parts = append(parts, "untrusted-text-v2", strings.Join(strings.Fields(input.QuestionText), " "))
	}
	raw := strings.Join(parts, "|")
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func (s *Service) doSingleFlight(
	ctx context.Context,
	key string,
	fn func() (ai.QuestionAssistResult, error),
) (ai.QuestionAssistResult, error) {
	s.mu.Lock()
	if existing, ok := s.flights[key]; ok {
		s.mu.Unlock()
		select {
		case <-ctx.Done():
			return ai.QuestionAssistResult{}, ctx.Err()
		case <-existing.done:
			return existing.out, existing.err
		}
	}
	flight := &assistFlight{done: make(chan struct{})}
	s.flights[key] = flight
	s.mu.Unlock()

	// The leader owns the flight until fn returns. Run cleanup before
	// re-raising a panic so waiters unblock with an error instead of
	// blocking forever, and the key is released from the map.
	defer func() {
		recovered := recover()
		if recovered != nil {
			flight.err = errAssistFlightPanicked
		}
		close(flight.done)
		s.mu.Lock()
		delete(s.flights, key)
		s.mu.Unlock()
		if recovered != nil {
			panic(recovered)
		}
	}()

	flight.out, flight.err = fn()
	return flight.out, flight.err
}

func errorCategory(err error) string {
	if err == nil {
		return ""
	}
	raw := strings.ToLower(strings.TrimSpace(err.Error()))
	if len(raw) > 160 {
		raw = raw[:160]
	}
	return raw
}

func truncate(value string, max int) string {
	runes := []rune(value)
	if len(runes) <= max {
		return value
	}
	return string(runes[:max])
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func minDuration(a, b time.Duration) time.Duration {
	if a < b {
		return a
	}
	return b
}

func timePtr(value time.Time) *time.Time {
	return &value
}
