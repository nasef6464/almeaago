package reportinghttp

import (
	"net/http"
	"net/url"

	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
)

func (h *Handler) publishedGoalSupply(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r)
	if !ok {
		return
	}
	params, err := url.ParseQuery(r.URL.RawQuery)
	page := 1
	if err != nil || len(params) > 1 || (len(params) == 1 && (len(params["page"]) != 1 || params.Get("page") == "")) {
		writeError(w, reportingapp.ErrInvalidInput)
		return
	}
	if params.Has("page") {
		page, err = parsePositive(params.Get("page"))
		if err != nil {
			writeError(w, err)
			return
		}
	}
	out, err := h.service.PublishedGoalSupply(r.Context(), actor.User, page)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
