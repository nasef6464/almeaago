package organizationshttp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitydomain "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
	"github.com/nasef6464/almeaago/internal/platform/httpguard"
)

type Authenticator interface {
	Authenticate(ctx context.Context, rawToken string) (identityapp.Authenticated, error)
	VerifyCSRF(auth identityapp.Authenticated, rawToken string) error
}

type Handler struct {
	service        *orgapp.Service
	inquiryService *orgapp.SchoolInquiryService
	auth           Authenticator
}

func New(service *orgapp.Service, auth Authenticator, inquiryService ...*orgapp.SchoolInquiryService) http.Handler {
	var inqSvc *orgapp.SchoolInquiryService
	if len(inquiryService) > 0 {
		inqSvc = inquiryService[0]
	}
	h := &Handler{service: service, auth: auth, inquiryService: inqSvc}
	r := chi.NewRouter()

	r.Post("/inquiries", h.createSchoolInquiry)
	r.Get("/context", h.schoolContexts)
	r.Get("/teacher-workspace", h.teacherWorkspace)
	r.Get("/admin/portfolio", h.schoolPortfolio)
	r.Get("/admin/portfolio-summary", h.schoolPortfolioSummary)
	r.Get("/", h.listSchools)
	r.Post("/", h.createSchool)
	r.Get("/{schoolId}", h.schoolByID)
	r.Patch("/{schoolId}", h.updateSchool)
	r.Delete("/{schoolId}", h.archiveSchool)

	r.Get("/{schoolId}/classes", h.listClasses)
	r.Post("/{schoolId}/classes", h.createClass)
	r.Patch("/{schoolId}/classes/{classId}", h.updateClass)
	r.Delete("/{schoolId}/classes/{classId}", h.archiveClass)

	r.Get("/{schoolId}/roster", h.roster)
	r.Post("/{schoolId}/students", h.addStudent)
	// Share the existing scoped student operations, never the director's role.
	studentControls := &LegacyHandler{service: service, auth: auth, adminStudentControls: true}
	r.Get("/{schoolId}/students", studentControls.directorStudents)
	r.Put("/{schoolId}/students/{studentId}/class", studentControls.directorMoveStudent)
	r.Patch("/{schoolId}/students/{studentId}", studentControls.directorUpdateStudentBasic)
	r.Patch("/{schoolId}/students/{studentId}/active", studentControls.directorSetStudentActive)
	r.Post("/{schoolId}/students/{studentId}/generated-password/reissue", studentControls.reissueGeneratedStudentPassword)
	r.Post("/{schoolId}/students/{studentId}/generated-password/ack", studentControls.ackGeneratedStudentPassword)
	r.Get("/{schoolId}/supervisor/enrollment-quota", h.supervisorEnrollmentQuota)
	r.Post("/{schoolId}/supervisor/students", h.supervisorAddStudent)
	r.Put("/{schoolId}/supervisor/students/{studentId}/class", h.supervisorMoveStudent)

	r.Put("/{schoolId}/memberships", h.upsertMembership)
	r.Get("/{schoolId}/supervisors", h.listSupervisorPlacements)
	r.Put("/{schoolId}/supervisors/{userId}", h.setSupervisorPlacement)
	r.Get("/{schoolId}/directors", h.listDirectors)
	r.Put("/{schoolId}/directors/{userId}", h.upsertDirector)
	r.Get("/{schoolId}/assignments", h.listAssignments)
	r.Put("/{schoolId}/assignments", h.upsertAssignment)

	return httpguard.GuardUUIDs(r)
}

type schoolResponse struct {
	ID        string                `json:"id"`
	Code      string                `json:"code"`
	Name      string                `json:"name"`
	Status    string                `json:"status"`
	Metadata  json.RawMessage       `json:"metadata"`
	Stats     orgdomain.SchoolStats `json:"stats"`
	CreatedAt string                `json:"createdAt"`
	UpdatedAt string                `json:"updatedAt"`
}

type classResponse struct {
	ID        string          `json:"id"`
	SchoolID  string          `json:"schoolId"`
	Code      string          `json:"code"`
	Name      string          `json:"name"`
	Status    string          `json:"status"`
	Metadata  json.RawMessage `json:"metadata"`
	CreatedAt string          `json:"createdAt"`
	UpdatedAt string          `json:"updatedAt"`
}

func (h *Handler) listSchools(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	query, err := parseSchoolQuery(r)
	if err != nil {
		writeError(w, err)
		return
	}
	page, err := h.service.ListSchools(r.Context(), auth.User, query)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]schoolResponse, 0, len(page.Schools))
	for _, school := range page.Schools {
		items = append(items, presentSchool(school))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"schools":    items,
		"pagination": pagination(page.Page, page.Limit, page.Total),
	})
}

func (h *Handler) createSchool(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Code     string          `json:"code"`
		Name     string          `json:"name"`
		Metadata json.RawMessage `json:"metadata"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	school, err := h.service.CreateSchool(r.Context(), auth.User, orgapp.CreateSchoolInput{
		Code: payload.Code, Name: payload.Name, Metadata: payload.Metadata,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"school": presentSchool(school)})
}

func (h *Handler) schoolByID(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	school, err := h.service.SchoolByID(r.Context(), auth.User, chi.URLParam(r, "schoolId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"school": presentSchool(school)})
}

func (h *Handler) updateSchool(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Name     *string                 `json:"name"`
		Status   *orgdomain.SchoolStatus `json:"status"`
		Metadata *json.RawMessage        `json:"metadata"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	school, err := h.service.UpdateSchool(r.Context(), auth.User, chi.URLParam(r, "schoolId"), orgapp.UpdateSchoolInput{
		Name: payload.Name, Status: payload.Status, Metadata: payload.Metadata,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"school": presentSchool(school)})
}

func (h *Handler) archiveSchool(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	school, err := h.service.ArchiveSchool(r.Context(), auth.User, chi.URLParam(r, "schoolId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"school": presentSchool(school)})
}

func (h *Handler) listClasses(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	query, err := parseClassQuery(r)
	if err != nil {
		writeError(w, err)
		return
	}
	page, err := h.service.ListClasses(r.Context(), auth.User, chi.URLParam(r, "schoolId"), query)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]classResponse, 0, len(page.Classes))
	for _, classroom := range page.Classes {
		items = append(items, presentClass(classroom))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"classes":    items,
		"pagination": pagination(page.Page, page.Limit, page.Total),
	})
}

func (h *Handler) createClass(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Code     string          `json:"code"`
		Name     string          `json:"name"`
		Metadata json.RawMessage `json:"metadata"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	classroom, err := h.service.CreateClass(r.Context(), auth.User, chi.URLParam(r, "schoolId"), orgapp.CreateClassInput{
		Code: payload.Code, Name: payload.Name, Metadata: payload.Metadata,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"class": presentClass(classroom)})
}

func (h *Handler) updateClass(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Name     *string                `json:"name"`
		Status   *orgdomain.ClassStatus `json:"status"`
		Metadata *json.RawMessage       `json:"metadata"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	classroom, err := h.service.UpdateClass(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		chi.URLParam(r, "classId"),
		orgapp.UpdateClassInput{Name: payload.Name, Status: payload.Status, Metadata: payload.Metadata},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"class": presentClass(classroom)})
}

func (h *Handler) archiveClass(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	classroom, err := h.service.ArchiveClass(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		chi.URLParam(r, "classId"),
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"class": presentClass(classroom)})
}

func (h *Handler) roster(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	query, err := parseRosterQuery(r)
	if err != nil {
		writeError(w, err)
		return
	}
	page, err := h.service.Roster(r.Context(), auth.User, chi.URLParam(r, "schoolId"), query)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"members":    page.Members,
		"pagination": pagination(page.Page, page.Limit, page.Total),
	})
}

func (h *Handler) addStudent(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Name         string `json:"name"`
		Email        string `json:"email"`
		Password     string `json:"password"`
		ClassID      string `json:"classId"`
		OperationID  string `json:"operationId"`
		PasswordMode string `json:"passwordMode"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	result, err := h.service.AdminAddStudent(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		orgdomain.DirectorStudentCreate{
			Name:         payload.Name,
			Email:        payload.Email,
			Password:     payload.Password,
			ClassID:      payload.ClassID,
			OperationID:  payload.OperationID,
			PasswordMode: payload.PasswordMode,
		},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	status := http.StatusOK
	if result.Created && !result.Replayed {
		status = http.StatusCreated
	}
	body := map[string]any{
		"student": map[string]any{
			"studentId": result.Student.StudentID,
			"name":      result.Student.Name,
			"email":     result.Student.Email,
			"phone":     result.Student.Phone,
			"isActive":  result.Student.Active,
			"classId":   result.Student.ClassID,
			"className": result.Student.ClassName,
		},
		"created":         result.Created,
		"replayed":        result.Replayed,
		"credentialState": result.CredentialState,
	}
	if result.GeneratedPassword != "" {
		body["generatedPassword"] = result.GeneratedPassword
	}
	writeJSON(w, status, body)
}

func (h *Handler) authenticate(
	w http.ResponseWriter,
	r *http.Request,
	requireCSRF bool,
) (identityapp.Authenticated, bool) {
	// School data and permission failures must not survive a scope revocation in a cache.
	w.Header().Set("Cache-Control", "private, no-store")
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	auth, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeIdentityError(w, err)
		return identityapp.Authenticated{}, false
	}
	if requireCSRF {
		if err := h.auth.VerifyCSRF(auth, identitysession.CSRFToken(r)); err != nil {
			writeIdentityError(w, err)
			return identityapp.Authenticated{}, false
		}
	}
	return auth, true
}

func parseSchoolQuery(r *http.Request) (orgdomain.SchoolListQuery, error) {
	var q orgdomain.SchoolListQuery
	if err := parsePageLimit(r, &q.Page, &q.Limit); err != nil {
		return q, err
	}
	q.Search = strings.TrimSpace(r.URL.Query().Get("search"))
	if raw := strings.TrimSpace(r.URL.Query().Get("status")); raw != "" {
		status := orgdomain.SchoolStatus(raw)
		q.Status = &status
	}
	return q, nil
}

func parseClassQuery(r *http.Request) (orgdomain.ClassListQuery, error) {
	var q orgdomain.ClassListQuery
	if err := parsePageLimit(r, &q.Page, &q.Limit); err != nil {
		return q, err
	}
	q.Search = strings.TrimSpace(r.URL.Query().Get("search"))
	if raw := strings.TrimSpace(r.URL.Query().Get("status")); raw != "" {
		status := orgdomain.ClassStatus(raw)
		q.Status = &status
	}
	return q, nil
}

func parseRosterQuery(r *http.Request) (orgdomain.RosterQuery, error) {
	var q orgdomain.RosterQuery
	if err := parsePageLimit(r, &q.Page, &q.Limit); err != nil {
		return q, err
	}
	q.Search = strings.TrimSpace(r.URL.Query().Get("search"))
	q.ClassID = strings.TrimSpace(r.URL.Query().Get("classId"))
	if raw := strings.TrimSpace(r.URL.Query().Get("role")); raw != "" {
		role := identitydomain.Role(raw)
		q.Role = &role
	}
	if raw := strings.TrimSpace(r.URL.Query().Get("isActive")); raw != "" {
		active, err := strconv.ParseBool(raw)
		if err != nil {
			return q, orgapp.ErrInvalidInput
		}
		q.Active = &active
	}
	return q, nil
}

func presentSchool(school orgdomain.School) schoolResponse {
	stats := school.Stats
	if stats.ContractStatus == "" {
		stats.ContractStatus = "none"
	}
	return schoolResponse{
		ID: school.ID, Code: school.Code, Name: school.Name, Status: string(school.Status),
		Metadata: school.Metadata, Stats: stats,
		CreatedAt: school.CreatedAt.UTC().Format("2006-01-02T15:04:05Z07:00"),
		UpdatedAt: school.UpdatedAt.UTC().Format("2006-01-02T15:04:05Z07:00"),
	}
}

func presentClass(classroom orgdomain.Class) classResponse {
	return classResponse{
		ID: classroom.ID, SchoolID: classroom.SchoolID, Code: classroom.Code, Name: classroom.Name,
		Status: string(classroom.Status), Metadata: classroom.Metadata,
		CreatedAt: classroom.CreatedAt.UTC().Format("2006-01-02T15:04:05Z07:00"),
		UpdatedAt: classroom.UpdatedAt.UTC().Format("2006-01-02T15:04:05Z07:00"),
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
	// A school-role mutation must not silently apply the first document when
	// additional JSON or trailing garbage was sent in the same request.
	var trailing json.RawMessage
	if err := decoder.Decode(&trailing); err != io.EOF {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	return true
}

func writeIdentityError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, identityapp.ErrUnauthenticated):
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
	case errors.Is(err, identityapp.ErrCSRF):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
	case errors.Is(err, identityapp.ErrAccountDisabled):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Account is disabled"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, orgapp.ErrInvalidInput):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
	case errors.Is(err, orgapp.ErrForbidden), errors.Is(err, orgdomain.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
	case errors.Is(err, orgdomain.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Organization record not found"})
	case errors.Is(err, orgdomain.ErrSupervisorQuota):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "وصل المشرف إلى الحد المسموح لإضافة الطلاب."})
	case errors.Is(err, orgdomain.ErrSchoolCapacity):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "تم بلوغ السعة المحددة في عقد المدرسة. راجع عدد المقاعد أو الفصول."})
	case errors.Is(err, orgdomain.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "Organization record conflicts with an existing record"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
