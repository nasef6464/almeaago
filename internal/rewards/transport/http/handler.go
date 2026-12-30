package rewardshttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type Authenticator interface {
	Authenticate(context.Context, string) (identityapp.Authenticated, error)
	VerifyCSRF(identityapp.Authenticated, string) error
}

type Handler struct {
	service *rewardsapp.Service
	auth    Authenticator
}

func New(service *rewardsapp.Service, auth Authenticator) http.Handler {
	h := &Handler{service: service, auth: auth}
	r := chi.NewRouter()
	r.Get("/me", h.getMySummary)
	r.Get("/teacher/nominations", h.nominations(false, false))
	r.Post("/teacher/nominations", h.nominations(false, true))
	r.Post("/teacher/nominations/{nominationId}/withdraw", h.nominations(false, true))
	r.Get("/supervisor/nominations", h.nominations(true, false))
	r.Post("/supervisor/nominations/{nominationId}/review", h.nominations(true, true))
	r.Get("/achievements", h.listMyAchievements)
	r.Get("/appeals", h.appeals(false, false))
	r.Post("/appeals/{entryId}", h.appeals(false, true))
	r.Get("/admin/appeals", h.appeals(true, false))
	r.Post("/admin/appeals/{appealId}/reply", h.appeals(true, true))
	r.Get("/finance/budgets", h.pendingBudgets)
	r.Post("/finance/budgets/{budgetId}/approve", h.approveBudget)
	r.Get("/admin/campaigns", h.listCampaigns)
	r.Post("/admin/campaigns", h.createCampaign)
	r.Post("/admin/rules", h.createRule)
	r.Post("/admin/adjust", h.recordAdjustment)
	r.Get("/admin/reconcile/{accountId}", h.reconcile)
	r.Get("/admin/redemptions/{accountId}", h.reviewRedemptions)
	r.Get("/admin/reconcile-budgets", h.reconcileBudgets)
	r.Get("/admin/reconcile-budget/{budgetId}", h.reconcileBudget)
	r.Get("/admin/settings/kill-switch", h.getKillSwitch)
	r.Put("/admin/settings/kill-switch", h.setKillSwitch)
	return r
}

func (h *Handler) authn(w http.ResponseWriter, r *http.Request, requireCSRF bool) (identityapp.Authenticated, bool) {
	a, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Authentication required.")
		return identityapp.Authenticated{}, false
	}
	if requireCSRF {
		if err := h.auth.VerifyCSRF(a, identitysession.CSRFToken(r)); err != nil {
			writeError(w, http.StatusForbidden, "csrf_invalid", "Invalid CSRF token.")
			return identityapp.Authenticated{}, false
		}
	}
	return a, true
}

func isAdmin(user identity.User) bool {
	return user.HasRole(identity.RoleAdmin)
}

func (h *Handler) getMySummary(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	out, err := h.service.GetMyAccountSummary(r.Context(), a.User, limit)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) listMyAchievements(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	items, err := h.service.ListAchievements(r.Context(), a.User)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"achievements": items})
}

func (h *Handler) listCampaigns(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	items, err := h.service.ListCampaigns(r.Context())
	if err != nil {
		writeDomainError(w, err)
		return
	}
	response := map[string]any{"campaigns": items}
	if r.URL.Query().Get("activity") == "recent" {
		activity, err := h.service.AdminActivity(r.Context())
		if err != nil {
			writeDomainError(w, err)
			return
		}
		response["activity"] = activity
	}
	writeJSON(w, http.StatusOK, response)
}

func (h *Handler) createCampaign(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	var body struct {
		Code          string                 `json:"code"`
		Title         string                 `json:"title"`
		ScopeType     string                 `json:"scopeType"`
		SchoolID      string                 `json:"schoolId"`
		Status        rewards.CampaignStatus `json:"status"`
		FundingSource rewards.FundingSource  `json:"fundingSource"`
		APCap         int64                  `json:"apCap"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Invalid JSON payload.")
		return
	}
	campaign, budget, err := h.service.CreateCampaignWithBudget(r.Context(), rewardsapp.CreateCampaignInput{
		Code:          body.Code,
		Title:         body.Title,
		ScopeType:     body.ScopeType,
		SchoolID:      body.SchoolID,
		Status:        body.Status,
		FundingSource: body.FundingSource,
		APCap:         body.APCap,
		ActorUserID:   a.User.ID,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"campaign": campaign, "budget": budget})
}

func (h *Handler) createRule(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	var body struct {
		Code         string             `json:"code"`
		Version      int                `json:"version"`
		CampaignID   string             `json:"campaignId"`
		EventType    string             `json:"eventType"`
		XPAmount     int                `json:"xpAmount"`
		APAmount     int                `json:"apAmount"`
		PerUserLimit *int               `json:"perUserLimit"`
		Status       rewards.RuleStatus `json:"status"`
		Conditions   map[string]any     `json:"conditions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Invalid JSON payload.")
		return
	}
	rule, err := h.service.CreateRule(r.Context(), rewardsapp.CreateRuleInput{
		Code:         body.Code,
		Version:      body.Version,
		CampaignID:   body.CampaignID,
		EventType:    body.EventType,
		XPAmount:     body.XPAmount,
		APAmount:     body.APAmount,
		PerUserLimit: body.PerUserLimit,
		Status:       body.Status,
		Conditions:   body.Conditions,
		ActorUserID:  a.User.ID,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"rule": rule})
}

func (h *Handler) recordAdjustment(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	var body struct {
		SubjectType    rewards.SubjectType   `json:"subjectType"`
		SubjectID      string                `json:"subjectId"`
		Currency       rewards.Currency      `json:"currency"`
		SignedDelta    int64                 `json:"signedDelta"`
		FundingSource  rewards.FundingSource `json:"fundingSource"`
		IdempotencyKey string                `json:"idempotencyKey"`
		Reason         string                `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Invalid JSON payload.")
		return
	}
	entry, err := h.service.RecordAdjustment(r.Context(), rewardsapp.AdjustmentInput{
		SubjectType:    body.SubjectType,
		SubjectID:      body.SubjectID,
		Currency:       body.Currency,
		SignedDelta:    body.SignedDelta,
		FundingSource:  body.FundingSource,
		IdempotencyKey: body.IdempotencyKey,
		Reason:         body.Reason,
		ActorUserID:    a.User.ID,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"entry": entry})
}

func (h *Handler) reconcile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	rep, err := h.service.ReconcileAccount(r.Context(), chi.URLParam(r, "accountId"))
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"reconciliation": rep})
}

func (h *Handler) reconcileBudgets(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	reports, err := h.service.ReconcileBudgets(r.Context())
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"budgets": reports})
}

func (h *Handler) reconcileBudget(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	rep, err := h.service.ReconcileBudget(r.Context(), chi.URLParam(r, "budgetId"))
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"budgetReconciliation": rep})
}

func (h *Handler) getKillSwitch(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	st, err := h.service.GetKillSwitch(r.Context())
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"killSwitch": st})
}

func (h *Handler) setKillSwitch(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	var body struct {
		Enabled bool   `json:"enabled"`
		Reason  string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Invalid JSON payload.")
		return
	}
	st, err := h.service.SetNewGrantsEnabled(r.Context(), body.Enabled, a.User.ID, body.Reason)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"killSwitch": st})
}

func writeDomainError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, rewards.ErrNominationForbidden):
		writeError(w, http.StatusForbidden, "forbidden", "School nomination not permitted.")
	case errors.Is(err, rewards.ErrRedemptionReviewForbidden):
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
	case errors.Is(err, rewards.ErrReviewForbidden):
		writeError(w, http.StatusForbidden, "forbidden", "Independent budget reviewer required.")
	case errors.Is(err, rewards.ErrInvalidInput):
		writeError(w, http.StatusBadRequest, "invalid_input", err.Error())
	case errors.Is(err, rewards.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", err.Error())
	case errors.Is(err, rewards.ErrInsufficientBalance),
		errors.Is(err, rewards.ErrBudgetExhausted),
		errors.Is(err, rewards.ErrRuleInactive),
		errors.Is(err, rewards.ErrPerUserLimitReached),
		errors.Is(err, rewards.ErrAlreadyReversed),
		errors.Is(err, rewards.ErrIdempotencyMismatch),
		errors.Is(err, rewards.ErrConflict):
		writeError(w, http.StatusConflict, "conflict", err.Error())
	case errors.Is(err, rewards.ErrKillSwitchActive):
		writeError(w, http.StatusServiceUnavailable, "grants_paused", err.Error())
	default:
		writeError(w, http.StatusInternalServerError, "internal_error", "Unexpected rewards error.")
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}
