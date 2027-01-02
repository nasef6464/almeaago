package learninghttp

import (
	"net/http"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func (h *Handler) speedDrill(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.DailySpeedDrill(r.Context(), authenticated.User, time.Now())
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) gradeSpeedDrill(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var in learning.SpeedDrillGradeWrite
	if !decodeLearningWriteJSON(w, r, &in, 16<<10) {
		return
	}
	out, err := h.service.GradeSpeedDrill(r.Context(), authenticated.User, time.Now(), in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"result": out})
}
