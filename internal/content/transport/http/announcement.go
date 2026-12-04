package contenthttp

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
)

func decodeAnnouncementJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		var oversized *http.MaxBytesError
		if errors.As(err, &oversized) {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"message": "Announcement payload too large"})
			return false
		}
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	var trailing json.RawMessage
	if err := decoder.Decode(&trailing); err != io.EOF {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	return true
}

func (h *Handler) getPublicAnnouncementAds(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if h.announcements == nil {
		writeJSON(w, http.StatusOK, map[string]any{"announcementAds": []content.AnnouncementAd{}})
		return
	}
	items, err := h.announcements.ListPublic(r.Context())
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"announcementAds": items})
}

func (h *Handler) listAnnouncementAds(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	if h.announcements == nil {
		writeJSON(w, http.StatusOK, map[string]any{"announcementAds": []content.AnnouncementAd{}})
		return
	}
	items, err := h.announcements.ListAdmin(r.Context(), auth.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"announcementAds": items})
}

func (h *Handler) createAnnouncementAd(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	if h.announcements == nil {
		writeError(w, contentapp.ErrInvalidInput)
		return
	}
	var input content.AnnouncementAdCreate
	if !decodeAnnouncementJSON(w, r, &input) {
		return
	}
	created, err := h.announcements.Create(r.Context(), auth.User, input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"announcementAd": created})
}

func (h *Handler) updateAnnouncementAd(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	if h.announcements == nil {
		writeError(w, content.ErrNotFound)
		return
	}
	var patch content.AnnouncementAdPatch
	if !decodeAnnouncementJSON(w, r, &patch) {
		return
	}
	updated, err := h.announcements.Update(r.Context(), auth.User, chi.URLParam(r, "id"), patch)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"announcementAd": updated})
}

func (h *Handler) deleteAnnouncementAd(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	if h.announcements == nil {
		writeError(w, content.ErrNotFound)
		return
	}
	if err := h.announcements.Delete(r.Context(), auth.User, chi.URLParam(r, "id")); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"success": true})
}
