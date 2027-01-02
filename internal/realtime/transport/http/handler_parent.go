package realtimehttp

import "net/http"

func (h *Handler) parentSessions(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	rows, err := h.service.ParentClassroomSessions(r.Context(), authenticated.User, r.URL.Query().Get("studentId"))
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"sessions": rows})
}
