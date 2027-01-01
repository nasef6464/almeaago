package learninghttp

import (
	"errors"
	"net/http"
	"net/url"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
)

// readGoalCoverage serves the student's own goal coverage. Unavailability
// is a first-class result, not an error: when the shadow feature is off or
// the path has no sole published goal, an authenticated student gets
// 200 null (the web client types this as GoalCoverage | null and hides the
// card), instead of a 404 on every result page. An explicitly requested
// revision that is draft/foreign stays 404 so its existence is not leaked.
func (h *Handler) readGoalCoverage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	query, err := url.ParseQuery(r.URL.RawQuery)
	pathOnly := len(query) == 1
	exact := len(query) == 3 && len(query["goalId"]) == 1 && query.Get("goalId") != "" &&
		len(query["version"]) == 1 && query.Get("version") != ""
	if err != nil || len(query["pathId"]) != 1 || (!pathOnly && !exact) {
		writeError(w, learningapp.ErrInvalidInput)
		return
	}
	if h.goalCoverage == nil {
		if strings.TrimSpace(actor.User.ID) == "" || !actor.User.HasRole(identity.RoleStudent) {
			writeError(w, learningapp.ErrForbidden)
			return
		}
		writeJSON(w, http.StatusOK, nil)
		return
	}
	coverage, err := h.goalCoverage.Read(r.Context(), actor.User, query.Get("pathId"), query.Get("goalId"), query.Get("version"))
	if err != nil {
		if pathOnly && errors.Is(err, learningapp.ErrNotFound) {
			writeJSON(w, http.StatusOK, nil)
			return
		}
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, coverage)
}
