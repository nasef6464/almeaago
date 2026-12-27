package contenthttp

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
)

func NewCourses(service *contentapp.Service, auth Authenticator) http.Handler {
	h := &Handler{service: service, auth: auth}
	r := chi.NewRouter()
	r.Get("/", h.listCourses)
	r.Get("/public", h.publicCourses)
	r.Post("/", h.createCourse)
	r.Get("/{id}", h.getCourse)
	r.Put("/{id}", h.updateCourse)
	r.Delete("/{id}", h.deleteKind("course", "id"))
	r.Post("/bulk-delete", h.bulkDeleteKind("course"))
	r.Patch("/{id}/workflow", h.courseWorkflow)
	r.Patch("/{id}/publication", h.coursePublication)
	r.Post("/{id}/enroll", h.enrollCourse)
	r.Post("/{id}/join", h.enrollCourse)
	r.Get("/{id}/modules", h.listCourseModules)
	r.Post("/{id}/modules", h.createCourseModule)
	r.Put("/{id}/modules/{moduleId}", h.updateCourseModule)
	r.Delete("/{id}/modules/{moduleId}", h.deleteKind("course_module", "moduleId"))
	r.Put("/{id}/modules/{moduleId}/lessons/{lessonId}", h.placeCourseLesson)
	r.Delete("/{id}/modules/{moduleId}/lessons/{lessonId}", h.removeCourseLesson)
	return r
}

// publicCourses is intentionally anonymous; only the publication-filtered
// PostgreSQL read model may supply its response. No staff metadata is returned.
func (h *Handler) publicCourses(w http.ResponseWriter, r *http.Request) {
	limit, ok := parsePositiveInt(w, r.URL.Query().Get("limit"))
	if !ok {
		return
	}
	if limit == 0 {
		limit = 3
	}
	if limit > 100 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid pagination"})
		return
	}
	items, err := h.service.PublicCourses(r.Context(), limit, r.URL.Query().Get("pathId"))
	if err != nil {
		writeError(w, err)
		return
	}
	// Anonymous, identical for every visitor: let the edge cache it briefly.
	w.Header().Set("Cache-Control", "public, max-age=30, s-maxage=60")
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *Handler) listCourses(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	query, ok := parseListQuery(w, r)
	if !ok {
		return
	}
	page, err := h.service.ListCourses(r.Context(), auth.User, query)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]map[string]any, 0, len(page.Items))
	for _, row := range page.Items {
		items = append(items, presentCourseSummary(row))
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "page": page.Page, "limit": page.Limit, "hasMore": page.HasMore})
}

func (h *Handler) createCourse(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input contentapp.CourseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	row, err := h.service.CreateCourse(r.Context(), auth.User, input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"course": presentCourse(row)})
}

func (h *Handler) getCourse(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	row, err := h.service.StaffCourse(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"course": presentCourse(row)})
}

func (h *Handler) updateCourse(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input contentapp.UpdateCourseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	row, err := h.service.UpdateCourse(r.Context(), auth.User, chi.URLParam(r, "id"), input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"course": presentCourse(row)})
}

func (h *Handler) courseWorkflow(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input contentapp.WorkflowInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := h.service.SetCourseWorkflowResult(r.Context(), auth.User, chi.URLParam(r, "id"), input)
	if err != nil {
		if errors.Is(err, contentapp.ErrAuthorNotification) {
			writeJSON(w, http.StatusBadGateway, map[string]any{
				"course": presentCourse(result.Course), "authorNotified": false,
				"message": "الرفض اتحفظ، والإشعار ما اتبعتش. المؤلف هيرى ملاحظات المراجعة عند فتح الدورة.",
			})
			return
		}
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"course": presentCourse(result.Course), "authorNotified": result.AuthorNotified})
}

func (h *Handler) coursePublication(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input contentapp.PublicationInput
	if !decodeJSON(w, r, &input) {
		return
	}
	row, err := h.service.SetCoursePublication(r.Context(), auth.User, chi.URLParam(r, "id"), input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"course": presentCourse(row)})
}

func (h *Handler) enrollCourse(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	courseID := chi.URLParam(r, "id")
	resp, err := h.service.EnrollFreeCourse(r.Context(), auth.User, courseID)
	if err != nil {
		if errors.Is(err, contentapp.ErrCoursePurchaseRequired) {
			writeJSON(w, http.StatusForbidden, map[string]any{
				"success":  false,
				"enrolled": false,
				"code":     "COURSE_PURCHASE_REQUIRED",
				"courseId": courseID,
				"message":  "Paid course requires verified purchase or package access",
			})
			return
		}
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}
