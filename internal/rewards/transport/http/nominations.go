package rewardshttp

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func (h *Handler) nominations(supervisor, write bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		a, ok := h.authn(w, r, write)
		if !ok {
			return
		}
		if !write {
			items, err := h.service.ListNominations(r.Context(), a.User, supervisor, r.URL.Query().Get("schoolId"), r.URL.Query().Get("before"))
			if err != nil {
				writeDomainError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"nominations": items})
			return
		}
		if id := chi.URLParam(r, "nominationId"); id != "" {
			if err := h.service.FinishNomination(r.Context(), a.User, id, supervisor); err != nil {
				writeDomainError(w, err)
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		var in rewards.NominationInput
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
		dec.DisallowUnknownFields()
		if dec.Decode(&in) != nil || dec.Decode(&struct{}{}) != io.EOF {
			writeError(w, http.StatusBadRequest, "invalid_json", "Invalid nomination payload.")
			return
		}
		item, err := h.service.SubmitNomination(r.Context(), a.User, in)
		if err != nil {
			writeDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, item)
	}
}
