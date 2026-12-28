package aihttp

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/redis/go-redis/v9"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	"github.com/nasef6464/almeaago/internal/platform/ratelimit"
)

type Authenticator interface {
	Authenticate(context.Context, string) (identityapp.Authenticated, error)
	VerifyCSRF(identityapp.Authenticated, string) error
}

type Handler struct {
	service *aiapp.Service
	auth    Authenticator
	limits  chatLimits
}

type Options struct {
	RateLimitRedis *redis.Client
}

func New(service *aiapp.Service, auth Authenticator, options ...Options) http.Handler {
	var client *redis.Client
	if len(options) > 0 {
		client = options[0].RateLimitRedis
	}
	h := &Handler{service: service, auth: auth, limits: newChatLimits(guestChatDailyCap(), client)}
	r := chi.NewRouter()
	r.Get("/admin/providers", h.adminProviders)
	r.Patch("/admin/providers/{provider}", h.adminUpdateProvider)
	r.Post("/admin/providers/{provider}/test", h.adminTestProvider)
	r.Get("/admin/providers/{provider}/credentials", h.adminListProviderCredentials)
	r.Post("/admin/providers/{provider}/credentials", h.adminCreateProviderCredential)
	r.Patch("/admin/providers/{provider}/credentials/{credentialId}", h.adminUpdateProviderCredential)
	r.Delete("/admin/providers/{provider}/credentials/{credentialId}", h.adminDeleteProviderCredential)
	r.Post("/admin/circuit-breakers/reset", h.adminResetCircuitBreakers)
	r.Get("/admin/school-quotas", h.adminSchoolQuotas)
	r.Put("/admin/school-quotas/{schoolId}", h.adminUpdateSchoolQuota)
	r.Post("/admin/school-quotas/{schoolId}/reset", h.adminResetSchoolQuota)
	r.Get("/admin/interactions", h.adminInteractions)
	r.Get("/admin/usage", h.adminUsage)
	r.Get("/admin/readiness", h.adminReadiness)
	r.Get("/admin/copilot/tools", h.adminCopilotTools)
	r.Post("/admin/copilot", h.adminCopilot)
	r.Post("/question-assistant", h.questionAssistant)
	r.Post("/chat", h.studentChat)
	r.Post("/generate-assessment", h.generateAssessment)
	r.Get("/generate-assessment/access", h.generateAssessmentAccess)
	return r
}

func (h *Handler) authn(w http.ResponseWriter, r *http.Request, csrf bool) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	authenticated, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
		return identityapp.Authenticated{}, false
	}
	if csrf && h.auth.VerifyCSRF(authenticated, identitysession.CSRFToken(r)) != nil {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
		return identityapp.Authenticated{}, false
	}
	return authenticated, true
}

func parsePositive(raw string) (int, error) {
	if strings.TrimSpace(raw) == "" {
		return 0, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 {
		return 0, aiapp.ErrInvalidInput
	}
	return value, nil
}

func presentProvider(item ai.ProviderSetting) map[string]any {
	health := map[string]any{
		"consecutiveFailures": item.Health.ConsecutiveFailures,
		"openUntil":           item.Health.OpenUntil,
		"lastError":           item.Health.LastError,
		"lastSuccessAt":       item.Health.LastSuccessAt,
		"lastFailureAt":       item.Health.LastFailureAt,
		"updatedAt":           item.Health.UpdatedAt,
	}
	return map[string]any{
		"provider":         item.Provider,
		"enabled":          item.Enabled,
		"model":            item.Model,
		"baseUrl":          item.BaseURL,
		"priority":         item.Priority,
		"maxOutputTokens":  item.MaxOutputTokens,
		"revision":         item.Revision,
		"secretConfigured": item.SecretConfigured,
		"health":           health,
		"createdAt":        item.CreatedAt,
		"updatedAt":        item.UpdatedAt,
	}
}

func presentInteraction(item ai.Interaction) map[string]any {
	return map[string]any{
		"id":              item.ID,
		"userId":          item.UserID,
		"audience":        item.Audience,
		"endpoint":        item.Endpoint,
		"capability":      item.Capability,
		"provider":        item.Provider,
		"model":           item.Model,
		"status":          item.Status,
		"usedFallback":    item.UsedFallback,
		"cacheHit":        item.CacheHit,
		"questionId":      item.QuestionID,
		"questionVersion": item.QuestionVersion,
		"reviewCardId":    item.ReviewCardID,
		"promptVersion":   item.PromptVersion,
		"latencyMs":       item.LatencyMS,
		"inputTokens":     item.InputTokens,
		"outputTokens":    item.OutputTokens,
		"totalTokens":     item.TotalTokens,
		"cachedTokens":    item.CachedTokens,
		"usageEstimated":  item.UsageEstimated,
		"responseLength":  item.ResponseLength,
		"errorCategory":   item.ErrorCategory,
		"metadata":        item.Metadata,
		"retentionUntil":  item.RetentionUntil,
		"createdAt":       item.CreatedAt,
	}
}

func (h *Handler) adminProviders(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	rows, err := h.service.AdminProviders(r.Context(), authenticated.User)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		items = append(items, presentProvider(row))
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *Handler) adminUpdateProvider(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Enabled          bool   `json:"enabled"`
		Model            string `json:"model"`
		BaseURL          string `json:"baseUrl"`
		Priority         int    `json:"priority"`
		MaxOutputTokens  int    `json:"maxOutputTokens"`
		ExpectedRevision int    `json:"expectedRevision"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}
	item, err := h.service.UpdateProvider(r.Context(), authenticated.User, ai.Provider(chi.URLParam(r, "provider")), ai.ProviderSettingWrite{
		Enabled: payload.Enabled, Model: payload.Model, BaseURL: payload.BaseURL,
		Priority: payload.Priority, MaxOutputTokens: payload.MaxOutputTokens,
		ExpectedRevision: payload.ExpectedRevision,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"provider": presentProvider(item)})
}

func (h *Handler) adminTestProvider(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	out, err := h.service.TestProvider(r.Context(), authenticated.User, ai.Provider(chi.URLParam(r, "provider")))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"result": map[string]any{
			"text":     out.Text,
			"provider": out.Provider,
			"model":    out.Model,
			"usage": map[string]any{
				"inputTokens":  out.Usage.InputTokens,
				"outputTokens": out.Usage.OutputTokens,
				"totalTokens":  out.Usage.TotalTokens,
				"cachedTokens": out.Usage.CachedTokens,
				"estimated":    out.Usage.Estimated,
			},
		},
	})
}

func (h *Handler) adminInteractions(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	page, err := parsePositive(r.URL.Query().Get("page"))
	if err != nil {
		writeError(w, err)
		return
	}
	limit, err := parsePositive(r.URL.Query().Get("limit"))
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.AdminInteractions(r.Context(), authenticated.User, page, limit)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]map[string]any, 0, len(out.Items))
	for _, row := range out.Items {
		items = append(items, presentInteraction(row))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": items, "page": out.Page, "limit": out.Limit, "hasMore": out.HasMore,
	})
}

func (h *Handler) adminUsage(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.AdminUsage(r.Context(), authenticated.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"usage": out})
}

func (h *Handler) adminReadiness(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.AdminReadiness(r.Context(), authenticated.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"readiness": out})
}

func (h *Handler) adminResetCircuitBreakers(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	rows, err := h.service.ResetCircuitBreakers(r.Context(), authenticated.User)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		items = append(items, presentProvider(row))
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *Handler) adminSchoolQuotas(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	items, err := h.service.AdminSchoolQuotas(r.Context(), authenticated.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *Handler) adminResetSchoolQuota(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	item, err := h.service.ResetSchoolQuota(r.Context(), authenticated.User, chi.URLParam(r, "schoolId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"quota": item})
}

func (h *Handler) adminUpdateSchoolQuota(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var payload ai.SchoolQuotaWrite
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}
	var trailing json.RawMessage
	if err := decoder.Decode(&trailing); err != io.EOF {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}
	item, err := h.service.UpdateSchoolQuota(r.Context(), authenticated.User, chi.URLParam(r, "schoolId"), payload)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"quota": item})
}

func (h *Handler) adminCopilotTools(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	tools, err := h.service.AdminCopilotTools(r.Context(), authenticated.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"tools": tools})
}

func (h *Handler) adminCopilot(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var payload ai.AdminCopilotInput
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}
	var trailing json.RawMessage
	if err := dec.Decode(&trailing); err != io.EOF {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}
	out, err := h.service.AdminCopilot(r.Context(), authenticated.User, payload)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"result": out})
}

func (h *Handler) questionAssistant(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	var payload struct {
		QuestionID         string       `json:"questionId"`
		ReviewCardID       string       `json:"reviewCardId"`
		AttemptID          string       `json:"attemptId"`
		ResultID           string       `json:"resultId"`
		Context            string       `json:"context"`
		HelpLevel          ai.HelpLevel `json:"helpLevel"`
		Message            string       `json:"message"`
		BoardMode          string       `json:"boardMode"`
		BoardContext       string       `json:"boardContext"`
		ImageVersion       string       `json:"imageVersion"`
		TutorSessionID     string       `json:"tutorSessionId"`
		UserSelectedAnswer *int         `json:"userSelectedAnswer"`
		CorrectAnswer      *int         `json:"correctAnswer"`
		QuestionText       string       `json:"questionText"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10)).Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}
	out, err := h.service.QuestionAssist(r.Context(), authenticated.User, ai.QuestionAssistInput{
		ReviewCardID:       payload.ReviewCardID,
		QuestionID:         payload.QuestionID,
		AttemptID:          payload.AttemptID,
		ResultID:           payload.ResultID,
		Context:            payload.Context,
		HelpLevel:          payload.HelpLevel,
		Message:            payload.Message,
		BoardMode:          payload.BoardMode,
		BoardContext:       payload.BoardContext,
		ImageVersion:       payload.ImageVersion,
		TutorSessionID:     payload.TutorSessionID,
		UserSelectedAnswer: payload.UserSelectedAnswer,
		CorrectAnswer:      payload.CorrectAnswer,
		QuestionText:       payload.QuestionText,
	})
	if err != nil {
		writeError(w, err)
		return
	}

	resultMap := map[string]any{
		"text":          out.Text,
		"helpLevel":     out.HelpLevel,
		"provider":      out.Provider,
		"model":         out.Model,
		"usedFallback":  out.UsedFallback,
		"cacheHit":      out.CacheHit,
		"promptVersion": out.PromptVersion,
	}
	if out.Storyboard != nil {
		resultMap["storyboard"] = out.Storyboard
	}

	response := map[string]any{
		"text":                out.Text,
		"helpLevel":           out.HelpLevel,
		"provider":            out.Provider,
		"model":               out.Model,
		"usedFallback":        out.UsedFallback,
		"cacheHit":            out.CacheHit,
		"hasImage":            false,
		"imageSentToProvider": false,
		"result":              resultMap,
	}
	if out.Storyboard != nil {
		response["storyboard"] = out.Storyboard
	}

	writeJSON(w, http.StatusOK, response)
}

// Shared via Redis when available; falls back to process-local counters.
type chatLimits struct {
	guestMinute, guestHour, guestDay, userMinute *ratelimit.Limiter
}

func newChatLimits(guestDaily int, clients ...*redis.Client) chatLimits {
	var client *redis.Client
	if len(clients) > 0 {
		client = clients[0]
	}
	return chatLimits{
		guestMinute: ratelimit.NewWithRedis(5, time.Minute, client, "ai-chat-guest-minute"),
		guestHour:   ratelimit.NewWithRedis(30, time.Hour, client, "ai-chat-guest-hour"),
		guestDay:    ratelimit.NewWithRedis(guestDaily, 24*time.Hour, client, "ai-chat-guest-day"),
		userMinute:  ratelimit.NewWithRedis(20, time.Minute, client, "ai-chat-user-minute"),
	}
}

func guestChatDailyCap() int {
	if v, err := strconv.Atoi(os.Getenv("AI_GUEST_CHAT_DAILY_CAP")); err == nil && v > 0 {
		return v
	}
	return 500
}

func tooManyChats(w http.ResponseWriter, wait time.Duration) {
	secs := int(wait.Seconds()) + 1
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	writeJSON(w, http.StatusTooManyRequests, map[string]string{"message": "Too many chat requests, try again later"})
}

func (h *Handler) studentChat(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	var studentID string
	if h.auth != nil {
		token := identitysession.Token(r)
		if token != "" {
			auth, err := h.auth.Authenticate(r.Context(), token)
			if err == nil {
				studentID = auth.User.ID
			}
		}
	}
	if studentID != "" {
		if ok, wait := h.limits.userMinute.Allow(studentID); !ok {
			tooManyChats(w, wait)
			return
		}
	} else {
		ip := ratelimit.PeerIP(r)
		for _, l := range []*ratelimit.Limiter{h.limits.guestMinute, h.limits.guestHour} {
			if ok, wait := l.Allow(ip); !ok {
				tooManyChats(w, wait)
				return
			}
		}
		if ok, wait := h.limits.guestDay.Allow("all-guests"); !ok {
			tooManyChats(w, wait)
			return
		}
	}

	var payload struct {
		Message        string            `json:"message"`
		TutorSessionID string            `json:"tutorSessionId"`
		Image          *ai.ChatImageData `json:"image"`
		History        []ai.ChatTurn     `json:"history"`
		Context        ai.ChatContext    `json:"context"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}

	resp, err := h.service.StudentChat(r.Context(), studentID, ai.StudentChatInput{
		Message:        payload.Message,
		Image:          payload.Image,
		TutorSessionID: payload.TutorSessionID,
		History:        payload.History,
		Context:        payload.Context,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *Handler) generateAssessmentAccess(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	allowed, err := h.service.AssessmentGeneratorAccess(r.Context(), auth.User)
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]bool{"allowed": allowed})
}

func (h *Handler) generateAssessment(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authn(w, r, true)
	if !ok {
		return
	}

	allowed, err := h.service.AssessmentGeneratorAccess(r.Context(), auth.User)
	if err != nil {
		writeError(w, err)
		return
	}
	if !allowed {
		writeError(w, aiapp.ErrForbidden)
		return
	}

	var input ai.GenerateAssessmentInput

	contentType := r.Header.Get("Content-Type")
	if strings.HasPrefix(contentType, "multipart/form-data") {
		r.Body = http.MaxBytesReader(w, r.Body, 11<<20)
		if err := r.ParseMultipartForm(10 << 20); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Failed to parse form or file exceeds 10MB limit"})
			return
		}
		defer r.MultipartForm.RemoveAll()
		input.RequestID = r.FormValue("requestId")
		input.PromptText = r.FormValue("prompt")
		input.SchoolID = r.FormValue("schoolId")
		input.PathID = r.FormValue("pathId")
		input.SubjectID = r.FormValue("subjectId")

		file, header, err := r.FormFile("file")
		if err == nil && file != nil {
			defer file.Close()
			dataBytes, err := io.ReadAll(http.MaxBytesReader(w, file, 10<<20))
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"message": "File exceeds 10MB limit"})
				return
			}
			mime := header.Header.Get("Content-Type")
			if mime == "" || mime == "application/octet-stream" {
				mime = http.DetectContentType(dataBytes)
			}
			input.Media = &ai.ChatImageData{
				Data:     base64.StdEncoding.EncodeToString(dataBytes),
				MimeType: mime,
			}
		}
	} else {
		var payload struct {
			RequestID  string            `json:"requestId"`
			PathID     string            `json:"pathId"`
			SubjectID  string            `json:"subjectId"`
			PromptText string            `json:"promptText"`
			SchoolID   string            `json:"schoolId"`
			Media      *ai.ChatImageData `json:"media"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 10<<20)).Decode(&payload); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
			return
		}
		input.RequestID = payload.RequestID
		input.PromptText = payload.PromptText
		input.SchoolID = payload.SchoolID
		input.PathID = payload.PathID
		input.SubjectID = payload.SubjectID
		input.Media = payload.Media
	}

	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()

	// Extracting questions from an uploaded PDF can legitimately use most of the
	// 60s generation budget. The server-wide 30s WriteTimeout would otherwise
	// close the connection before the result is written, so extend the write
	// deadline for this route only. This is best effort: wrapped writers that
	// do not support deadlines (for example httptest.ResponseRecorder) return
	// http.ErrNotSupported, and a failure to extend the deadline must not turn a
	// completed generation into an error response.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(65 * time.Second))

	result, err := h.service.GenerateAssessment(ctx, auth.User, input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, aiapp.ErrInvalidInput):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid AI request"})
	case errors.Is(err, aiapp.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
	case errors.Is(err, aiapp.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "AI context not found"})
	case errors.Is(err, ai.ErrProviderBudget):
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"message": "تم الوصول إلى الحد اليومي لاستخدام الذكاء الاصطناعي. لم يُرسل الاختبار إلى المزود."})
	case errors.Is(err, aiapp.ErrGenerationBudget):
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"message": "تم الوصول إلى الحد اليومي لتوليد الأسئلة. حاول لاحقًا دون تكرار الطلب الحالي."})
	case errors.Is(err, aiapp.ErrGenerationPending):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "طلب التوليد نفسه قيد المعالجة. أعد المحاولة بنفس الطلب لاحقًا؛ لن يُعاد إرساله للمزود."})
	case errors.Is(err, aiapp.ErrGenerationUncertain):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "تعذر تأكيد نتيجة هذا الطلب. لن يُعاد إرساله تلقائيًا تجنبًا للتكلفة المكررة."})
	case errors.Is(err, aiapp.ErrGenerationBusy):
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"code": "generation_not_dispatched", "message": "المزود مشغول ولم يُرسل إليه الطلب. يمكنك المحاولة يدويًا لاحقًا."})
	case errors.Is(err, aiapp.ErrGenerationAttachment):
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"message": "المزود المحدد لا يدعم قراءة الملف المرفق. استخدم مصنع الكتب والاستيراد المحلي أو أدخل نصًا واضحًا؛ لم يُرسل الملف للمزود."})
	case errors.Is(err, aiapp.ErrGenerationOutput):
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"message": "لم يعطِ المزود أسئلة بإجابات محددة وصحيحة البنية. راجع أو عدّل المصدر قبل توليد جديد؛ لم تُنشأ أسئلة."})
	case errors.Is(err, aiapp.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "AI state conflict"})
	case errors.Is(err, aiapp.ErrUnavailable):
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "AI provider unavailable"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
