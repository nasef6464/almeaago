package commercehttp

import (
	"net/http"
)

func (h *Handler) publicCatalog(w http.ResponseWriter, r *http.Request) {
	page, e := parseInt(r.URL.Query().Get("page"))
	if e != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid pagination"})
		return
	}
	limit, e := parseInt(r.URL.Query().Get("limit"))
	if e != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid pagination"})
		return
	}
	out, e := h.service.PublicCatalog(r.Context(), page, limit, r.URL.Query().Get("pathId"), r.URL.Query().Get("subjectId"), r.URL.Query().Get("contentType"))
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 200, out)
}
func (h *Handler) publicPaymentOptions(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, h.checkout.PublicPaymentOptions())
}

func (h *Handler) publicMemberships(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if h.service == nil {
		writeJSON(w, 200, map[string]any{"items": []any{}})
		return
	}
	out, err := h.service.PublicMemberships(r.Context())
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, 200, out)
}

func (h *Handler) studentAccessSummary(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if h.service == nil {
		writeJSON(w, 200, map[string]any{"summary": map[string]any{
			"activeTierId":       "free_starter",
			"allowedPaths":       []string{},
			"schoolAllowedPaths": []string{},
		}})
		return
	}
	out, err := h.service.StudentAccessSummary(r.Context(), a.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"summary": out})
}
