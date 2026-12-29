package learninghttp

import (
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	"net/http"
)

func (h *Handler) adminContentGapPreview(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	actor, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if !actor.User.HasRole(identity.RoleAdmin) {
		writeError(w, learningapp.ErrForbidden)
		return
	}
	var in learningapp.ContentGapPreviewInput
	if !decodeLearningWriteJSON(w, r, &in, 64*1024) {
		return
	}
	out, err := h.service.AdminContentGapPreview(r.Context(), actor.User, in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
