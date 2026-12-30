package commercehttp

import "net/http"

func (h *Handler) schoolAccessCodesSummary(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	out, err := h.access.SchoolAccessCodesSummary(r.Context(), a.User, r.URL.Query().Get("schoolId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
