package aihttp

import (
	"encoding/json"
	"io"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

func presentProviderCredential(item ai.ProviderCredential) map[string]any {
	return map[string]any{
		"id":            item.ID,
		"provider":      item.Provider,
		"label":         item.Label,
		"keyHint":       item.KeyHint,
		"priority":      item.Priority,
		"enabled":       item.Enabled,
		"failureCount":  item.FailureCount,
		"lastError":     item.LastError,
		"cooldownUntil": item.CooldownUntil,
		"lastUsedAt":    item.LastUsedAt,
		"lastSuccessAt": item.LastSuccessAt,
		"lastFailureAt": item.LastFailureAt,
		"createdAt":     item.CreatedAt,
		"updatedAt":     item.UpdatedAt,
	}
}

func decodeStrictJSON(w http.ResponseWriter, r *http.Request, limit int64, dst any) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return false
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return false
	}
	return true
}

func (h *Handler) adminListProviderCredentials(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	rows, err := h.service.AdminProviderCredentials(r.Context(), authenticated.User, ai.Provider(chi.URLParam(r, "provider")))
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	items := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		items = append(items, presentProviderCredential(row))
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *Handler) adminCreateProviderCredential(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		RequestID string `json:"requestId"`
		Label     string `json:"label"`
		APIKey    string `json:"apiKey"`
		Priority  int    `json:"priority"`
	}
	if !decodeStrictJSON(w, r, 8<<10, &payload) {
		return
	}
	item, err := h.service.CreateProviderCredential(r.Context(), authenticated.User, ai.Provider(chi.URLParam(r, "provider")), aiapp.ProviderCredentialInput{
		RequestID: payload.RequestID, Label: payload.Label, APIKey: payload.APIKey, Priority: payload.Priority,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"credential": presentProviderCredential(item)})
}

func (h *Handler) adminUpdateProviderCredential(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Label             string     `json:"label"`
		Priority          int        `json:"priority"`
		Enabled           *bool      `json:"enabled"`
		ResetFailures     bool       `json:"resetFailures"`
		ExpectedUpdatedAt *time.Time `json:"expectedUpdatedAt"`
	}
	if !decodeStrictJSON(w, r, 8<<10, &payload) {
		return
	}
	if payload.Enabled == nil || payload.ExpectedUpdatedAt == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}
	item, err := h.service.UpdateProviderCredential(r.Context(), authenticated.User, ai.Provider(chi.URLParam(r, "provider")), chi.URLParam(r, "credentialId"), aiapp.ProviderCredentialPatch{
		Label: payload.Label, Priority: payload.Priority, Enabled: *payload.Enabled, ResetFailures: payload.ResetFailures,
		ExpectedUpdatedAt: payload.ExpectedUpdatedAt,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"credential": presentProviderCredential(item)})
}

func (h *Handler) adminDeleteProviderCredential(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if err := h.service.DeleteProviderCredential(r.Context(), authenticated.User, ai.Provider(chi.URLParam(r, "provider")), chi.URLParam(r, "credentialId")); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true})
}
