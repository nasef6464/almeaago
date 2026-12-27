package questionhttp

import (
	"net/http"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (h *Handler) duplicateStemPreflight(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input struct {
		Items []question.StemDuplicateInput `json:"items"`
	}
	if !decodeImportJSON(w, r, &input) {
		return
	}
	warnings, incomplete, err := h.service.DuplicateStemWarnings(r.Context(), auth.User, input.Items)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"warnings": warnings, "warningsUnavailable": incomplete})
}
