package realtimehttp

import (
	"net/http"

	"github.com/go-chi/chi/v5"
)

type joinPayload struct {
	PIN    string
	Method string
}

func (h *Handler) joinByPIN(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload joinPayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	refund, wait := h.pinLimit.reserve(r, authenticated.User.ID)
	if refund == nil {
		writePINLimit(w, wait)
		return
	}
	participant, session, err := h.service.JoinByPIN(r.Context(), authenticated.User, payload.PIN, payload.Method)
	if err != nil {
		// Failure consumes the reserved budget for the window.
		writeError(w, err)
		return
	}
	refund()
	writeJSON(w, http.StatusOK, map[string]any{
		"participant": presentParticipant(participant), "session": presentSession(session),
	})
}

func (h *Handler) joinSession(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	participant, session, err := h.service.Join(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"participant": presentParticipant(participant), "session": presentSession(session),
	})
}

func (h *Handler) studentState(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.StudentCurrent(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), r.URL.Query().Get("stateToken"))
	if err != nil {
		writeError(w, err)
		return
	}
	if out.Unchanged {
		writeJSON(w, http.StatusOK, map[string]any{"unchanged": true, "stateToken": out.StateToken, "serverNow": out.ServerNow})
		return
	}
	body := map[string]any{"state": presentStudentState(*out.State)}
	if out.StateToken != "" {
		body["stateToken"] = out.StateToken
	}
	writeJSON(w, http.StatusOK, body)
}

type answerPayload struct {
	SelectedOptionIndex int
}

func (h *Handler) answer(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	ordinal, err := ordinalParam(r)
	if err != nil {
		writeError(w, err)
		return
	}
	var payload answerPayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.Answer(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), ordinal, payload.SelectedOptionIndex,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"response": map[string]any{
			"questionOrdinal":     out.QuestionOrdinal,
			"selectedOptionIndex": out.SelectedOptionIndex,
			"submittedAt":         out.SubmittedAt,
		},
	})
}

func (h *Handler) aggregate(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.Aggregate(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"aggregate": presentAggregate(out)})
}

func (h *Handler) presentation(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	if r.URL.Query().Get("view") == "projector" {
		out, status, err := h.service.ProjectorProgress(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
		if err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"progress": out, "status": status})
		return
	}
	if r.URL.Query().Get("view") == "student" {
		out, err := h.service.StudentResponseDetail(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), r.URL.Query().Get("studentId"))
		if err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"responses": out})
		return
	}
	out, err := h.service.Presentation(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"presentation": presentPresentation(out)})
}
