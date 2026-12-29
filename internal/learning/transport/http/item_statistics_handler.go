package learninghttp

import (
	"errors"
	"net/http"
	"net/url"
	"strconv"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func (h *Handler) adminItemStatistics(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if !actor.User.HasRole(identity.RoleAdmin) {
		writeError(w, learningapp.ErrForbidden)
		return
	}
	query, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(query) != 5 {
		writeError(w, learningapp.ErrInvalidInput)
		return
	}
	for _, key := range []string{"assessmentId", "assessmentVersion", "pathId", "subjectId", "month"} {
		if len(query[key]) != 1 || query.Get(key) == "" {
			writeError(w, learningapp.ErrInvalidInput)
			return
		}
	}
	version, err := strconv.Atoi(query.Get("assessmentVersion"))
	if err != nil || version < 1 {
		writeError(w, learningapp.ErrInvalidInput)
		return
	}
	report, err := h.service.AdminItemStatistics(r.Context(), actor.User, query.Get("assessmentId"), version, query.Get("pathId"), query.Get("subjectId"), query.Get("month"))
	if errors.Is(err, learning.ErrCTTCohortLimit) {
		writeJSON(w, http.StatusConflict, map[string]string{"message": "CTT diagnostic exceeds the offline cohort limit"})
		return
	}
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, report)
}
