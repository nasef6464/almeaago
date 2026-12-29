package reportinghttp

import (
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"net/http"
)

func (h *Handler) intelligenceOverview(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	days, err := parsePositive(q.Get("days"))
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.IntelligenceOverview(r.Context(), actor.User, reporting.IntelligenceQuery{PathID: q.Get("pathId"), SubjectID: q.Get("subjectId"), Days: days})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
