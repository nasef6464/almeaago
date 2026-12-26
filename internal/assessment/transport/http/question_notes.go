package assessmenthttp

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	app "github.com/nasef6464/almeaago/internal/assessment/application"
)

func (h *AttemptHandler) saveQuestionNote(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var body struct {
		Note string `json:"note"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	if !decode(w, r, &body) {
		return
	}
	if err := h.service.SaveQuestionNote(r.Context(), auth.User, chi.URLParam(r, "id"), chi.URLParam(r, "questionId"), body.Note); err != nil {
		writeAttemptError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(http.StatusNoContent)
}

func (h *AttemptHandler) getQuestionNote(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	note, err := h.service.GetQuestionNote(r.Context(), auth.User, chi.URLParam(r, "id"), chi.URLParam(r, "questionId"))
	if err != nil {
		writeAttemptError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"note": note})
}

func (h *AttemptHandler) listQuestionNotes(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	page := 1
	if raw := r.URL.Query().Get("page"); raw != "" {
		var err error
		page, err = strconv.Atoi(raw)
		if err != nil {
			writeAttemptError(w, app.ErrInvalidInput)
			return
		}
	}
	notes, more, err := h.service.ListQuestionNotes(r.Context(), auth.User, page)
	if err != nil {
		writeAttemptError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"items": notes, "hasMore": more})
}
