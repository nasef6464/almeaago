package assessmenthttp

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	app "github.com/nasef6464/almeaago/internal/assessment/application"
)

func getNotePage(r *http.Request) (int, error) {
	if s := r.URL.Query().Get("page"); s != "" {
		return strconv.Atoi(s)
	}
	return 1, nil
}

func (h *AttemptHandler) listQuestionNoteGroups(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	page, err := getNotePage(r)
	if err != nil {
		writeAttemptError(w, app.ErrInvalidInput)
		return
	}
	items, more, err := h.service.ListQuestionNoteGroups(r.Context(), auth.User, page)
	if err != nil {
		writeAttemptError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "hasMore": more})
}

func (h *AttemptHandler) listQuestionNoteDetails(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	page, err := getNotePage(r)
	version, versionErr := strconv.Atoi(chi.URLParam(r, "version"))
	if err != nil || versionErr != nil {
		writeAttemptError(w, app.ErrInvalidInput)
		return
	}
	items, more, err := h.service.ListQuestionNoteDetails(r.Context(), auth.User, chi.URLParam(r, "questionId"), version, page)
	if err != nil {
		writeAttemptError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "hasMore": more})
}

func (h *AttemptHandler) setQuestionNoteGroupStatus(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	version, err := strconv.Atoi(chi.URLParam(r, "version"))
	if err != nil {
		writeAttemptError(w, app.ErrInvalidInput)
		return
	}
	var body struct {
		Status           string `json:"status"`
		ExpectedRevision int    `json:"expectedRevision"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1024)
	if !decode(w, r, &body) {
		return
	}
	if err = h.service.SetQuestionNoteGroupStatus(r.Context(), auth.User, chi.URLParam(r, "questionId"), version, body.ExpectedRevision, body.Status); err != nil {
		writeAttemptError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(http.StatusNoContent)
}
