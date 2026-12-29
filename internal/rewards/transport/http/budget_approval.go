package rewardshttp

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"
)

func (h *Handler) pendingBudgets(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	items, err := h.service.PendingBudgets(r.Context(), a.User.ID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"budgets": items})
}

func (h *Handler) approveBudget(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var body struct {
		Revision int    `json:"revision"`
		APCap    *int64 `json:"apCap"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
	dec.DisallowUnknownFields()
	if dec.Decode(&body) != nil || dec.Decode(&struct{}{}) != io.EOF || body.APCap == nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Invalid approval payload.")
		return
	}
	err := h.service.ApproveBudget(r.Context(), a.User.ID, chi.URLParam(r, "budgetId"), body.Revision, *body.APCap)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
