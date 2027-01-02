package organizationshttp

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
)

func (h *LegacyHandler) directorOverviewAccess(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	schoolID := chi.URLParam(r, "schoolId")
	if err := h.service.DirectorOverviewAccess(r.Context(), auth.User, schoolID); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"allowed":  true,
		"schoolId": schoolID,
	})
}

func (h *LegacyHandler) directorOverview(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	overview, err := h.service.DirectorOverview(r.Context(), auth.User, chi.URLParam(r, "schoolId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, overview)
}

func (h *LegacyHandler) directorAcademicAssessments(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	workspace, err := h.service.DirectorAcademicAssessments(r.Context(), auth.User, chi.URLParam(r, "schoolId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, workspace)
}

func (h *LegacyHandler) directorAssessmentDefinition(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if r.URL.RawQuery != "" {
		writeError(w, orgapp.ErrInvalidInput)
		return
	}
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	definition, err := h.service.DirectorAssessmentDefinition(r.Context(), auth.User,
		chi.URLParam(r, "schoolId"), chi.URLParam(r, "assessmentId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, definition)
}

func (h *LegacyHandler) directorAssessmentContext(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if r.URL.RawQuery != "" {
		writeError(w, orgapp.ErrInvalidInput)
		return
	}
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	schoolID := chi.URLParam(r, "schoolId")
	definition, err := h.service.DirectorAssessmentDefinition(r.Context(), auth.User,
		schoolID, chi.URLParam(r, "assessmentId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id": definition.AssessmentID, "schoolId": schoolID,
		"canManage": definition.CanManage, "canClone": definition.CanClone,
		"canEditContent":      definition.CanEditContent,
		"canManageDefinition": false, "isPublished": definition.IsPublished,
	})
}

func (h *LegacyHandler) directorAssessmentReport(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	report, err := h.service.DirectorAssessmentReport(r.Context(), auth.User,
		chi.URLParam(r, "schoolId"), chi.URLParam(r, "assessmentId"))
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, report)
}

func (h *LegacyHandler) directorAssessmentLearners(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	params := r.URL.Query()
	for key, values := range params {
		if len(values) != 1 || (key != "page" && key != "limit" && key != "status" && key != "search") {
			writeError(w, orgapp.ErrInvalidInput)
			return
		}
	}
	query := orgdomain.DirectorAssessmentLearnerQuery{Page: 1, Limit: 12, Status: params.Get("status"), Search: params.Get("search")}
	if raw, exists := params["page"]; exists {
		value, err := strconv.Atoi(raw[0])
		if err != nil || value < 1 {
			writeError(w, orgapp.ErrInvalidInput)
			return
		}
		query.Page = value
	}
	if raw, exists := params["limit"]; exists {
		value, err := strconv.Atoi(raw[0])
		if err != nil || value < 1 {
			writeError(w, orgapp.ErrInvalidInput)
			return
		}
		query.Limit = value
	}
	result, err := h.service.DirectorAssessmentLearners(r.Context(), auth.User,
		chi.URLParam(r, "schoolId"), chi.URLParam(r, "assessmentId"), query)
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, result)
}

func (h *LegacyHandler) directorAssessmentLearnerResult(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	result, err := h.service.DirectorAssessmentLearnerResult(r.Context(), auth.User,
		chi.URLParam(r, "schoolId"), chi.URLParam(r, "assessmentId"), chi.URLParam(r, "attemptId"))
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, result)
}

func (h *LegacyHandler) directorCreateAcademicAssessment(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Title                 string                                     `json:"title"`
		ClassID               string                                     `json:"classId"`
		ClassIDs              []string                                   `json:"classIds"`
		StudentIDs            []string                                   `json:"studentIds"`
		TargetScope           string                                     `json:"targetScope"`
		PathID                string                                     `json:"pathId"`
		SubjectID             string                                     `json:"subjectId"`
		QuestionIDs           []string                                   `json:"questionIds"`
		Settings              *orgdomain.DirectorAssessmentSettings      `json:"settings"`
		AssessmentKind        string                                     `json:"assessmentKind"`
		NormalMode            string                                     `json:"normalMode"`
		PracticeFeedbackMode  string                                     `json:"practiceFeedbackMode"`
		MockCategory          string                                     `json:"mockCategory"`
		MockTargetScore       *float64                                   `json:"mockTargetScore"`
		MockStrictSectionLock *bool                                      `json:"mockStrictSectionLock"`
		MockPresentationMode  string                                     `json:"mockPresentationMode"`
		Sections              []orgdomain.DirectorAssessmentSectionInput `json:"sections"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	created, err := h.service.DirectorCreateAssessment(
		r.Context(), auth.User, chi.URLParam(r, "schoolId"),
		orgdomain.DirectorAssessmentCreate{
			Title:                 payload.Title,
			ClassID:               payload.ClassID,
			ClassIDs:              payload.ClassIDs,
			StudentIDs:            payload.StudentIDs,
			TargetScope:           payload.TargetScope,
			PathID:                payload.PathID,
			SubjectID:             payload.SubjectID,
			QuestionIDs:           payload.QuestionIDs,
			RequestKey:            r.Header.Get("Idempotency-Key"),
			Settings:              payload.Settings,
			AssessmentKind:        payload.AssessmentKind,
			NormalMode:            payload.NormalMode,
			PracticeFeedbackMode:  payload.PracticeFeedbackMode,
			MockCategory:          payload.MockCategory,
			MockTargetScore:       payload.MockTargetScore,
			MockStrictSectionLock: payload.MockStrictSectionLock,
			MockPresentationMode:  payload.MockPresentationMode,
			Sections:              payload.Sections,
		},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"assessment": created})
}

func (h *LegacyHandler) directorAvailableAssessmentQuestions(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	limit := 30
	pageNumber := 1
	if value := r.URL.Query().Get("limit"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil {
			writeError(w, orgapp.ErrInvalidInput)
			return
		}
		limit = parsed
	}
	if value := r.URL.Query().Get("page"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil {
			writeError(w, orgapp.ErrInvalidInput)
			return
		}
		pageNumber = parsed
	}
	page, err := h.service.DirectorAssessmentQuestions(r.Context(), auth.User,
		chi.URLParam(r, "schoolId"), r.URL.Query().Get("pathId"),
		r.URL.Query().Get("subjectId"), r.URL.Query().Get("search"), pageNumber, limit)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func (h *LegacyHandler) directorAssessmentEligibleStudents(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	page, limit := 1, 20
	if value := r.URL.Query().Get("page"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil {
			writeError(w, orgapp.ErrInvalidInput)
			return
		}
		page = parsed
	}
	if value := r.URL.Query().Get("limit"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil {
			writeError(w, orgapp.ErrInvalidInput)
			return
		}
		limit = parsed
	}
	result, err := h.service.DirectorAssessmentEligibleStudents(r.Context(), auth.User, chi.URLParam(r, "schoolId"), r.URL.Query().Get("search"), page, limit)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}
