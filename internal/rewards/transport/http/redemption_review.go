package rewardshttp

import (
	"net/http"
	"net/url"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// A server-issued cursor is canonical UTC and keeps the full fractional precision.
var redemptionCursorTime = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$`)

func (h *Handler) reviewRedemptions(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if !isAdmin(a.User) {
		writeError(w, http.StatusForbidden, "forbidden", "Admin role required.")
		return
	}
	query, err := url.ParseQuery(r.URL.RawQuery)
	status := rewards.RedemptionReserved
	if err != nil {
		writeDomainError(w, rewards.ErrInvalidInput)
		return
	}
	for key, values := range query {
		if len(values) != 1 || (key != "status" && key != "beforeId" && key != "beforeCreatedAt") {
			writeDomainError(w, rewards.ErrInvalidInput)
			return
		}
	}
	if _, present := query["status"]; present {
		status = rewards.RedemptionStatus(query.Get("status"))
	}
	_, hasID := query["beforeId"]
	_, hasTime := query["beforeCreatedAt"]
	var before *rewards.RedemptionReviewCursor
	if hasID != hasTime {
		writeDomainError(w, rewards.ErrInvalidInput)
		return
	}
	if hasID {
		raw := query.Get("beforeCreatedAt")
		if len(raw) > 40 || !redemptionCursorTime.MatchString(raw) {
			writeDomainError(w, rewards.ErrInvalidInput)
			return
		}
		instant, err := time.Parse(time.RFC3339Nano, raw)
		if err != nil {
			writeDomainError(w, rewards.ErrInvalidInput)
			return
		}
		before = &rewards.RedemptionReviewCursor{ID: query.Get("beforeId"), CreatedAt: instant}
	}
	out, err := h.service.ReviewRedemptions(r.Context(), a.User, chi.URLParam(r, "accountId"), status, before)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"review": out})
}
