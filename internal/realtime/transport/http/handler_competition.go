package realtimehttp

import (
	"encoding/json"
	"github.com/go-chi/chi/v5"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
	"net/http"
)

type competitionPayload struct {
	DurationSeconds int
}

func (h *Handler) configureCompetition(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload competitionPayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.ConfigureCompetition(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), payload.DurationSeconds,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"challenge": presentCompetitionState(out)})
}

func (h *Handler) endCompetition(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	out, err := h.service.EndCompetition(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"challenge": presentCompetitionState(out)})
}

func (h *Handler) challengeState(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.ChallengeState(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	if out == nil {
		writeJSON(w, http.StatusOK, map[string]any{"challenge": nil})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"challenge": presentCompetitionState(*out)})
}

func (h *Handler) competition(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.Competition(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"competition": presentCompetition(out)})
}

func (h *Handler) endSession(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	out, err := h.service.End(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"report": json.RawMessage(out.Snapshot), "finalizedAt": out.FinalizedAt,
	})
}

func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.Report(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"report": json.RawMessage(out.Snapshot), "finalizedAt": out.FinalizedAt,
	})
}

func (h *Handler) getWhiteboard(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.GetWhiteboard(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"whiteboard": presentWhiteboard(out)})
}

type whiteboardPayload struct {
	Theme    realtime.WhiteboardTheme
	Elements json.RawMessage
}

func (h *Handler) saveWhiteboard(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload whiteboardPayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.SaveWhiteboard(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), payload.Theme, payload.Elements,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"whiteboard": presentWhiteboard(out)})
}
