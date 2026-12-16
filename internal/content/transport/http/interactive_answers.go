package contenthttp

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
)

func (h *Handler) getInteractiveAnswers(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	ids, err := h.service.ListInteractiveAnswers(r.Context(), auth.User, chi.URLParam(r, "courseId"), chi.URLParam(r, "lessonId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"accountId": auth.User.ID, "answeredQuestionIds": ids})
}

func (h *Handler) addInteractiveAnswers(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var req struct {
		AccountID   string   `json:"accountId"`
		QuestionIDs []string `json:"questionIds"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	// Guard queued local progress against a session change in another tab.
	// The authenticated account is always the only storage owner.
	if req.AccountID != auth.User.ID {
		writeError(w, contentapp.ErrForbidden)
		return
	}
	if err := h.service.AddInteractiveAnswers(r.Context(), auth.User, chi.URLParam(r, "courseId"), chi.URLParam(r, "lessonId"), req.QuestionIDs); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"accountId": auth.User.ID})
}
