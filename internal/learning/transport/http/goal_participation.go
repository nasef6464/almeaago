package learninghttp

import (
	"errors"
	"net/http"
	"net/url"
	"strings"

	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
)

func (h *Handler) listGoalParticipations(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	params, err := url.ParseQuery(r.URL.RawQuery)
	page := 1
	exact := len(params) == 2 && len(params["goalId"]) == 1 && params.Get("goalId") != "" && len(params["version"]) == 1 && params.Get("version") != ""
	if err != nil || (len(params) != 0 && !exact && (len(params) != 1 || len(params["page"]) != 1)) {
		writeError(w, learningapp.ErrInvalidInput)
		return
	}
	if params.Has("page") {
		page, err = parsePositive(params.Get("page"))
		if err != nil {
			writeError(w, err)
			return
		}
	}
	result, err := h.participation.List(r.Context(), actor.User, page, params.Get("goalId"), params.Get("version"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func (h *Handler) joinGoalParticipation(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var input struct {
		PathID        string `json:"pathId"`
		GoalID        string `json:"goalId"`
		GoalVersion   string `json:"goalVersion"`
		NoticeVersion string `json:"noticeVersion"`
	}
	if r.URL.RawQuery != "" {
		writeError(w, learningapp.ErrInvalidInput)
		return
	}
	if !decodeLearningWriteJSON(w, r, &input, 2048) {
		return
	}
	if err := h.participation.Join(r.Context(), actor.User, input.PathID, input.GoalID, input.GoalVersion, input.NoticeVersion, goalParticipationRevision(r)); err != nil {
		writeGoalParticipationError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) withdrawGoalParticipation(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	params, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(params) != 2 || len(params["goalId"]) != 1 || len(params["version"]) != 1 {
		writeError(w, learningapp.ErrInvalidInput)
		return
	}
	if err := h.participation.Withdraw(r.Context(), actor.User, params.Get("goalId"), params.Get("version"), goalParticipationRevision(r)); err != nil {
		writeGoalParticipationError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func goalParticipationRevision(r *http.Request) string {
	values := r.Header.Values("If-Match")
	if len(values) != 1 {
		return ""
	}
	etag := values[0]
	if !strings.HasPrefix(etag, "\"") || !strings.HasSuffix(etag, "\"") || len(etag) != 38 {
		return ""
	}
	return etag[1 : len(etag)-1]
}

func writeGoalParticipationError(w http.ResponseWriter, err error) {
	if errors.Is(err, learningapp.ErrConflict) {
		writeJSON(w, http.StatusPreconditionFailed, map[string]string{"message": "Goal participation changed"})
		return
	}
	writeError(w, err)
}
