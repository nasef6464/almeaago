package contenthttp

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
)

func NewManagement(service *contentapp.Service, auth Authenticator, fonts ...*contentapp.FontService) http.Handler {
	var fontService *contentapp.FontService
	if len(fonts) > 0 {
		fontService = fonts[0]
	}
	return NewManagementWithPresentation(service, auth, fontService, nil)
}

func NewManagementWithPresentation(
	service *contentapp.Service,
	auth Authenticator,
	fonts *contentapp.FontService,
	homepage *contentapp.HomepageService,
	contact ...*contentapp.ContactWidgetService,
) http.Handler {
	var contactService *contentapp.ContactWidgetService
	if len(contact) > 0 {
		contactService = contact[0]
	}
	return NewManagementWithAnnouncements(service, auth, fonts, homepage, contactService, nil)
}

func NewManagementWithAnnouncements(
	service *contentapp.Service,
	auth Authenticator,
	fonts *contentapp.FontService,
	homepage *contentapp.HomepageService,
	contact *contentapp.ContactWidgetService,
	announcements *contentapp.AnnouncementService,
) http.Handler {
	h := &Handler{service: service, auth: auth, fonts: fonts, homepage: homepage, contact: contact, announcements: announcements}
	r := chi.NewRouter()
	r.Get("/public-contact-widget", h.getPublicContactWidget)
	r.Get("/public-announcement-ads", h.getPublicAnnouncementAds)
	r.Get("/announcement-ads", h.listAnnouncementAds)
	r.Post("/announcement-ads", h.createAnnouncementAd)
	r.Patch("/announcement-ads/{id}", h.updateAnnouncementAd)
	r.Delete("/announcement-ads/{id}", h.deleteAnnouncementAd)
	if fonts != nil {
		r.Get("/platform-font-settings", h.getFontSettings)
		r.Patch("/platform-font-settings", h.patchFontSettings)
	}
	if homepage != nil {
		r.Get("/homepage-settings", h.getHomepageSettings)
		r.Patch("/homepage-settings", h.patchHomepageSettings)
	}
	// Explicit self route: the trainer dashboard reads /trainer-scopes/me,
	// which must not fall into {userId} (the platform UUID guard would
	// reject "me" as a malformed identifier before auth).
	r.Get("/trainer-scopes/me", h.getMyTrainerScope)
	r.Get("/trainer-scopes/{userId}", h.getTrainerScope)
	r.Put("/trainer-scopes/{userId}", h.setTrainerScope)
	return r
}

func (h *Handler) getPublicContactWidget(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "public, max-age=60")
	if h.contact == nil {
		writeJSON(w, http.StatusOK, content.DefaultContactWidgetSettings().PublicView())
		return
	}
	settings, err := h.contact.Get(r.Context())
	if err != nil {
		writeJSON(w, http.StatusOK, content.DefaultContactWidgetSettings().PublicView())
		return
	}
	writeJSON(w, http.StatusOK, settings.PublicView())
}

func (h *Handler) getMyTrainerScope(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	scope, err := h.service.TrainerScope(r.Context(), auth.User, "me")
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"scope": presentTrainerScope(scope)})
}

func (h *Handler) getTrainerScope(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	scope, err := h.service.TrainerScope(r.Context(), auth.User, chi.URLParam(r, "userId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"scope": presentTrainerScope(scope)})
}

func (h *Handler) setTrainerScope(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input contentapp.TrainerScopeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	scope, err := h.service.SetTrainerScope(r.Context(), auth.User, chi.URLParam(r, "userId"), input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"scope": presentTrainerScope(scope)})
}

func presentTrainerScope(scope content.TrainerScope) map[string]any {
	pathIDs := scope.PathIDs
	if pathIDs == nil {
		pathIDs = []string{}
	}
	subjectIDs := scope.SubjectIDs
	if subjectIDs == nil {
		subjectIDs = []string{}
	}
	return map[string]any{
		"userId":      scope.UserID,
		"pathIds":     pathIDs,
		"subjectIds":  subjectIDs,
		"permissions": scope.Permissions,
	}
}
