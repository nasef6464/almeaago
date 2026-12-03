package learninghttp

import (
	"net/http"
	"net/url"

	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
)

func (h *Handler) readGoalCoverage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	query, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(query) != 3 || len(query["pathId"]) != 1 || len(query["goalId"]) != 1 || len(query["version"]) != 1 {
		writeError(w, learningapp.ErrInvalidInput)
		return
	}
	coverage, err := h.goalCoverage.Read(r.Context(), actor.User, query.Get("pathId"), query.Get("goalId"), query.Get("version"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, coverage)
}
