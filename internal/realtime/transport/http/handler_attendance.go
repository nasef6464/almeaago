package realtimehttp

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type attendancePayload struct {
	Status realtime.AttendanceStatus
}

func (h *Handler) attendance(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload attendancePayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.SetAttendance(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), chi.URLParam(r, "studentId"), payload.Status,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"participant": presentParticipant(out)})
}

func (h *Handler) attendanceSnapshot(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.Attendance(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"attendance": presentAttendance(out)})
}
