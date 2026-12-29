package reportinghttp

import (
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"net/http"
)

func (h *Handler) intelligenceSchools(w http.ResponseWriter, r *http.Request) {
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
	page, err := parsePositive(q.Get("page"))
	if err != nil {
		writeError(w, err)
		return
	}
	limit, err := parsePositive(q.Get("limit"))
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.IntelligenceSchools(r.Context(), actor.User, reporting.IntelligenceSchoolsQuery{IntelligenceQuery: reporting.IntelligenceQuery{PathID: q.Get("pathId"), SubjectID: q.Get("subjectId"), Days: days}, Page: page, Limit: limit})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
