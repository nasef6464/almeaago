package organizationshttp

import (
	"github.com/go-chi/chi/v5"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"net/http"
)

func (h *Handler) listSupervisorPlacements(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	page, limit := 1, 50
	if err := parsePageLimit(r, &page, &limit); err != nil {
		writeError(w, err)
		return
	}
	result, err := h.service.ListSupervisorPlacements(r.Context(), auth.User, chi.URLParam(r, "schoolId"), page, limit)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}
func (h *Handler) setSupervisorPlacement(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input org.SupervisorPlacementWrite
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := h.service.SetSupervisorPlacement(r.Context(), auth.User, chi.URLParam(r, "schoolId"), chi.URLParam(r, "userId"), input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"supervisor": result})
}
