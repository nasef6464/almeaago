package realtimehttp

import "net/http"

func (h *Handler) studentLiveSessions(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	sessions, err := h.service.StudentLiveSessions(r.Context(), authenticated.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"sessions": sessions})
}
