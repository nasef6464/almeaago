package rewardshttp

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func (h *Handler) appeals(admin, write bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		a, ok := h.authn(w, r, write)
		if !ok {
			return
		}
		if (admin && !isAdmin(a.User)) || (!admin && !a.User.HasRole(identity.RoleStudent)) {
			writeError(w, http.StatusForbidden, "forbidden", "Role not permitted.")
			return
		}
		if !write {
			items, err := h.service.ListAppeals(r.Context(), a.User.ID, r.URL.Query().Get("before"), admin)
			if err != nil {
				writeDomainError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"appeals": items})
			return
		}
		var body struct {
			Text string `json:"text"`
		}
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
		dec.DisallowUnknownFields()
		if dec.Decode(&body) != nil || dec.Decode(&struct{}{}) != io.EOF {
			writeError(w, http.StatusBadRequest, "invalid_json", "Invalid appeal payload.")
			return
		}
		var err error
		if admin {
			err = h.service.ReplyAppeal(r.Context(), a.User.ID, chi.URLParam(r, "appealId"), body.Text)
		} else {
			err = h.service.SubmitAppeal(r.Context(), a.User.ID, chi.URLParam(r, "entryId"), body.Text)
		}
		if err != nil {
			writeDomainError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
