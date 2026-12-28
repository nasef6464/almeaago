package assessmenthttp

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	app "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
)

type PlacementHandler struct {
	service *app.PlacementService
	auth    Authenticator
}

func NewPlacements(service *app.PlacementService, auth Authenticator) http.Handler {
	h := &PlacementHandler{service: service, auth: auth}
	r := chi.NewRouter()
	r.Get("/", h.listStaff)
	r.Get("/available", h.available)
	r.Get("/subject-progress", h.subjectProgress)
	r.Get("/subject-access-guide", h.subjectAccessGuide)
	r.Patch("/{id}", h.patch)
	r.Delete("/{id}", h.delete)
	r.Post("/{id}/start", h.start)
	return r
}

func (h *PlacementHandler) delete(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if err := h.service.DeletePlacement(r.Context(), a.User, chi.URLParam(r, "id")); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

func (h *PlacementHandler) subjectProgress(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.SubjectProgress(r.Context(), a.User, r.URL.Query().Get("pathId"), r.URL.Query().Get("subjectId"), assessment.PlacementSlot(r.URL.Query().Get("slot")), assessment.Kind(r.URL.Query().Get("assessmentKind")))
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, out)
}

func (h *PlacementHandler) authn(w http.ResponseWriter, r *http.Request, csrf bool) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	a, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
		return identityapp.Authenticated{}, false
	}
	if csrf && h.auth.VerifyCSRF(a, identitysession.CSRFToken(r)) != nil {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
		return identityapp.Authenticated{}, false
	}
	return a, true
}

func (h *PlacementHandler) listStaff(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	page, err := atoi(r.URL.Query().Get("page"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid pagination"})
		return
	}
	limit, err := atoi(r.URL.Query().Get("limit"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid pagination"})
		return
	}
	out, err := h.service.ListStaffTopicPlacements(
		r.Context(),
		a.User,
		assessment.PlacementSlot(r.URL.Query().Get("slot")),
		r.URL.Query().Get("topicId"),
		page,
		limit,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, out)
}

func (h *PlacementHandler) available(w http.ResponseWriter, r *http.Request) {
	var actor identity.User
	if h.auth != nil {
		if a, err := h.auth.Authenticate(r.Context(), identitysession.Token(r)); err == nil {
			actor = a.User
		}
	}
	page, err := atoi(r.URL.Query().Get("page"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid pagination"})
		return
	}
	limit, err := atoi(r.URL.Query().Get("limit"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid pagination"})
		return
	}
	out, err := h.service.Learner(r.Context(), actor, assessment.LearnerPlacementQuery{
		Page: page, Limit: limit, CollectionID: r.URL.Query().Get("collectionId"),
		AssessmentKind: assessment.Kind(r.URL.Query().Get("assessmentKind")),
		Slot:           assessment.PlacementSlot(r.URL.Query().Get("slot")),
		PathID:         r.URL.Query().Get("pathId"), SubjectID: r.URL.Query().Get("subjectId"),
		CourseID: r.URL.Query().Get("courseId"), LessonID: r.URL.Query().Get("lessonId"), TopicID: r.URL.Query().Get("topicId"),
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *PlacementHandler) patch(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var in assessment.PlacementPatch
	if !decode(w, r, &in) {
		return
	}
	out, err := h.service.Patch(r.Context(), a.User, chi.URLParam(r, "id"), in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"placement": out})
}

func (h *PlacementHandler) start(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var in struct {
		StartKey string `json:"startKey"`
	}
	if !decode(w, r, &in) {
		return
	}
	out, err := h.service.Start(r.Context(), a.User, chi.URLParam(r, "id"), in.StartKey)
	if err != nil {
		writeAttemptError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"attempt": out})
}
