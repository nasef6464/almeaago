package contenthttp

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	"github.com/nasef6464/almeaago/internal/platform/studentquestion"
)

func (h *Handler) getFoundationCheckpointResults(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	ids, err := h.service.CurrentCheckpointResults(r.Context(), auth.User, "", chi.URLParam(r, "topicId"), chi.URLParam(r, "lessonId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"accountId": auth.User.ID, "answeredQuestionIds": ids})
}

func (h *Handler) submitCheckpoint(w http.ResponseWriter, r *http.Request) {
	courseID, topicID := chi.URLParam(r, "courseId"), chi.URLParam(r, "topicId")
	var auth identityapp.Authenticated
	// Only the already-public course preview may grade as a guest; its result
	// is ephemeral. An existing session must never be downgraded to guest.
	if topicID != "" || identitysession.Token(r) != "" {
		var ok bool
		auth, ok = h.authenticate(w, r, true)
		if !ok {
			return
		}
	}
	var req struct {
		AccountID           string `json:"accountId"`
		QuestionID          string `json:"questionId"`
		Revision            int    `json:"checkpointRevision"`
		SelectedOptionIndex *int   `json:"selectedOptionIndex"`
		Dismiss             bool   `json:"dismiss"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.AccountID != auth.User.ID {
		writeError(w, contentapp.ErrForbidden)
		return
	}
	result, err := h.service.SubmitCheckpoint(r.Context(), auth.User, courseID, topicID, chi.URLParam(r, "lessonId"), contentapp.CheckpointSubmission{QuestionID: req.QuestionID, Revision: req.Revision, SelectedOptionIndex: req.SelectedOptionIndex, Dismiss: req.Dismiss})
	if err != nil {
		writeError(w, err)
		return
	}
	// Serialize GradeResult directly: its omitempty fields keep the answer
	// key and explanation absent until completion, where a map would emit
	// "correctOptionIndex":null and break the unified grading contract.
	writeJSON(w, http.StatusOK, struct {
		AccountID string `json:"accountId"`
		studentquestion.GradeResult
	}{AccountID: auth.User.ID, GradeResult: result})
}
