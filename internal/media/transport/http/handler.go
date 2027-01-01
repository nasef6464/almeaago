package mediahttp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

type Authenticator interface {
	Authenticate(ctx context.Context, rawToken string) (identityapp.Authenticated, error)
	VerifyCSRF(auth identityapp.Authenticated, rawToken string) error
}

type Handler struct {
	service *mediaapp.Service
	auth    Authenticator
}

func New(service *mediaapp.Service, auth Authenticator) http.Handler {
	h := &Handler{service: service, auth: auth}
	r := chi.NewRouter()
	r.Post("/uploads/presign", h.presign)
	r.Post("/uploads/{id}/complete", h.complete)
	r.Get("/assets/{id}", h.getAsset)
	r.Get("/assets/{id}/figure-source", h.figureSource)
	r.Put("/assets/{id}/figure-source", h.figureSource)
	r.Get("/question-figures/{id}", h.draftFigure)
	r.Put("/question-figures/{questionID}/{revision}", h.uploadDraftFigure)
	return r
}

func (h *Handler) presign(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input mediaapp.PresignInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := h.service.Presign(r.Context(), auth.User, input)
	if err != nil {
		writeError(w, err)
		return
	}
	body := map[string]any{
		"asset":          presentAsset(result.Asset),
		"uploadRequired": result.UploadRequired,
	}
	if result.Target != nil {
		body["upload"] = map[string]any{
			"url":        result.Target.URL,
			"method":     result.Target.Method,
			"headers":    result.Target.Headers,
			"formFields": result.Target.FormFields,
			"expiresAt":  result.Target.ExpiresAt,
		}
	}
	writeJSON(w, http.StatusOK, body)
}

func (h *Handler) complete(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	asset, err := h.service.Complete(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"asset": presentAsset(asset)})
}

func (h *Handler) figureSource(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	save := r.Method == http.MethodPut
	auth, ok := h.authenticate(w, r, save)
	if !ok {
		return
	}
	var source []byte
	if save {
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, mediaapp.MaxSceneBytes))
		if err != nil || len(data) == 0 {
			writeError(w, mediaapp.ErrInvalidInput)
			return
		}
		source = data
	}
	data, err := h.service.FigureSource(r.Context(), auth.User, chi.URLParam(r, "id"), source)
	if err != nil {
		writeError(w, err)
		return
	}
	if save {
		writeJSON(w, 200, map[string]bool{"saved": true})
		return
	}
	writeJSON(w, http.StatusOK, json.RawMessage(data))
}

func (h *Handler) getAsset(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	asset, err := h.service.Get(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"asset": presentAsset(asset)})
}

func (h *Handler) draftFigure(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Add("Vary", "Cookie")
	w.Header().Add("Vary", "Sec-Fetch-Site")
	var actor identity.User
	site := r.Header.Get("Sec-Fetch-Site")
	if cookie, e := r.Cookie(identitysession.CookieName); e == nil && h.auth != nil && (site == "" || site == "same-origin" || site == "none") {
		if auth, err := h.auth.Authenticate(r.Context(), cookie.Value); err == nil {
			actor = auth.User
		}
	}
	data, err := h.service.DraftFigure(r.Context(), actor, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Header().Set("Content-Type", "image/webp")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	// The upload lane decodes WebP and reads back its SHA-256 on serve. Keep
	// the exact bytes: the fixed MIME type, nosniff and sandbox prevent document execution.
	_, _ = w.Write(data) // #nosec G705 -- verified WebP bytes, never HTML or caller-controlled MIME.
}

func (h *Handler) uploadDraftFigure(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	revision, err := strconv.Atoi(chi.URLParam(r, "revision"))
	if err != nil || r.Header.Get("Content-Type") != "image/webp" {
		writeError(w, mediaapp.ErrInvalidInput)
		return
	}
	asset, err := h.service.UploadDraftFigure(r.Context(), auth.User, chi.URLParam(r, "questionID"), revision, r.Header.Get("X-Content-SHA256"), r.Body)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"asset": presentAsset(asset)})
}

func (h *Handler) authenticate(w http.ResponseWriter, r *http.Request, csrf bool) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	auth, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
		return identityapp.Authenticated{}, false
	}
	if csrf {
		if err := h.auth.VerifyCSRF(auth, identitysession.CSRFToken(r)); err != nil {
			writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
			return identityapp.Authenticated{}, false
		}
	}
	return auth, true
}

func presentAsset(asset media.Asset) map[string]any {
	publicURL := asset.PublicURL
	// An active draft figure is private in storage (stored PublicURL is
	// empty), but authorized staff need its authorization-gated preview
	// path; the draftFigure handler still 404s learners before release.
	// Every other private key must never disclose a URL.
	if media.IsDraftFigureKey(asset.ObjectKey) && asset.Status == media.StatusActive {
		publicURL = media.DraftFigurePath(asset.ID)
	} else if media.IsPrivateObjectKey(asset.ObjectKey) {
		publicURL = ""
	}
	return map[string]any{
		"id":         asset.ID,
		"publicUrl":  publicURL,
		"mimeType":   asset.MimeType,
		"sizeBytes":  asset.SizeBytes,
		"sha256":     asset.SHA256,
		"version":    asset.Version,
		"status":     asset.Status,
		"verifiedAt": asset.VerifiedAt,
	}
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	return true
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, mediaapp.ErrInvalidInput):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid media request"})
	case errors.Is(err, mediaapp.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
	case errors.Is(err, media.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Asset not found"})
	case errors.Is(err, media.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "Asset metadata or upload verification conflict"})
	case errors.Is(err, media.ErrUnavailable):
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Media provider unavailable"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
