package reportinghttp

import (
	"net/http"

	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
)

func (h *Handler) independentGoalMeasurement(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r)
	if !ok {
		return
	}
	if r.URL.RawQuery != "" {
		writeError(w, reportingapp.ErrInvalidInput)
		return
	}
	result, err := h.service.IndependentGoalMeasurement(r.Context(), actor.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}
