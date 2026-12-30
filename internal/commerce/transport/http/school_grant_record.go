package commercehttp

import "net/http"

func (h *Handler) schoolGrantRecord(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	record, err := h.service.SchoolGrantRecord(r.Context(), a.User, r.URL.Query().Get("schoolId"), r.URL.Query().Get("productId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, record)
}
