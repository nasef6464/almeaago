package organizationshttp

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitydomain "github.com/nasef6464/almeaago/internal/identity/domain"
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// Serve the same roster transport to the two explicitly authorized audiences.
func (h *LegacyHandler) authenticateStudentControls(w http.ResponseWriter, r *http.Request, csrf bool) (identityapp.Authenticated, bool) {
	auth, ok := h.authenticate(w, r, csrf)
	if !ok {
		return auth, false
	}
	allowed := auth.User.HasRole(identitydomain.RoleSchoolAdmin)
	if h.adminStudentControls {
		allowed = auth.User.HasRole(identitydomain.RoleAdmin)
	}
	if !allowed {
		writeError(w, orgapp.ErrForbidden)
		return auth, false
	}
	return auth, true
}

func (h *LegacyHandler) directorStudents(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateStudentControls(w, r, false)
	if !ok {
		return
	}
	pageNumber := 1
	limit := 50
	if v := strings.TrimSpace(r.URL.Query().Get("page")); v != "" {
		if p, err := strconv.Atoi(v); err == nil && p > 0 {
			pageNumber = p
		}
	}
	if v := strings.TrimSpace(r.URL.Query().Get("limit")); v != "" {
		if l, err := strconv.Atoi(v); err == nil && l > 0 {
			limit = l
		}
	}
	page, err := h.service.DirectorStudents(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		orgdomain.DirectorStudentQuery{
			Page:    pageNumber,
			Limit:   limit,
			Search:  strings.TrimSpace(r.URL.Query().Get("search")),
			ClassID: strings.TrimSpace(r.URL.Query().Get("classId")),
		},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	students := make([]map[string]any, 0, len(page.Students))
	for _, student := range page.Students {
		students = append(students, presentLegacyDirectorStudent(student))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"students": students,
		"total":    page.Total,
		"page":     page.Page,
		"limit":    page.Limit,
	})
}

func (h *LegacyHandler) directorAddStudent(w http.ResponseWriter, r *http.Request) {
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
	result, err := h.service.DirectorAddStudent(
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
		"student":         presentLegacyDirectorStudent(result.Student),
		"created":         result.Created,
		"replayed":        result.Replayed,
		"credentialState": result.CredentialState,
	}
	if result.GeneratedPassword != "" {
		body["generatedPassword"] = result.GeneratedPassword
	}
	writeJSON(w, status, body)
}

// reissueGeneratedStudentPassword rotates an undelivered generated password.
// The new password appears only in this response; a replayed operation
// returns its credential state without a password.
func (h *LegacyHandler) reissueGeneratedStudentPassword(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateStudentControls(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		OperationID string `json:"operationId"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	schoolID := chi.URLParam(r, "schoolId")
	studentID := chi.URLParam(r, "studentId")
	var result orgdomain.GeneratedPasswordReissueResult
	var err error
	if h.adminStudentControls {
		result, err = h.service.AdminReissueGeneratedStudentPassword(r.Context(), auth.User, schoolID, studentID, payload.OperationID)
	} else {
		result, err = h.service.DirectorReissueGeneratedStudentPassword(r.Context(), auth.User, schoolID, studentID, payload.OperationID)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	body := map[string]any{
		"student":         presentLegacyDirectorStudent(result.Student),
		"replayed":        result.Replayed,
		"credentialState": result.CredentialState,
	}
	if result.GeneratedPassword != "" {
		body["generatedPassword"] = result.GeneratedPassword
	}
	writeJSON(w, http.StatusOK, body)
}

func (h *LegacyHandler) ackGeneratedStudentPassword(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateStudentControls(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		OperationID string `json:"operationId"`
		// CredentialFileConfirmed is the director's explicit confirmation
		// that the downloaded credentials file was saved. Without it the
		// ack is rejected: response receipt alone is not delivery.
		CredentialFileConfirmed bool `json:"credentialFileConfirmed"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	schoolID := chi.URLParam(r, "schoolId")
	studentID := chi.URLParam(r, "studentId")
	var state string
	var err error
	if h.adminStudentControls {
		state, err = h.service.AdminAckGeneratedStudentPassword(r.Context(), auth.User, schoolID, studentID, payload.OperationID, payload.CredentialFileConfirmed)
	} else {
		state, err = h.service.DirectorAckGeneratedStudentPassword(r.Context(), auth.User, schoolID, studentID, payload.OperationID, payload.CredentialFileConfirmed)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"credentialState": state})
}

func (h *LegacyHandler) directorMoveStudent(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateStudentControls(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		ClassID string `json:"classId"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	result, err := h.service.DirectorMoveStudent(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		chi.URLParam(r, "studentId"),
		payload.ClassID,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"student":    presentLegacyDirectorStudent(result.Student),
		"idempotent": result.Idempotent,
	})
}

func (h *LegacyHandler) directorUpdateStudentBasic(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateStudentControls(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Name  *string `json:"name"`
		Phone *string `json:"phone"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	result, err := h.service.DirectorUpdateStudentBasic(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		chi.URLParam(r, "studentId"),
		orgdomain.DirectorStudentBasicPatch{
			Name:  payload.Name,
			Phone: payload.Phone,
		},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"student": presentLegacyDirectorStudent(result.Student),
	})
}

func (h *LegacyHandler) directorSetStudentActive(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateStudentControls(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		IsActive bool `json:"isActive"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	result, err := h.service.DirectorSetStudentActive(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		chi.URLParam(r, "studentId"),
		payload.IsActive,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"student": presentLegacyDirectorStudent(result.Student),
	})
}

func presentLegacyDirectorStudent(student orgdomain.DirectorStudent) map[string]any {
	var classID any
	var className any
	if student.ClassID != "" {
		classID = student.ClassID
	}
	if student.ClassName != "" {
		className = student.ClassName
	}
	return map[string]any{
		"studentId": student.StudentID,
		"name":      student.Name,
		"email":     student.Email,
		"phone":     student.Phone,
		"isActive":  student.Active,
		"classId":   classID,
		"className": className,
	}
}
