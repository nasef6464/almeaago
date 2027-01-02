package organizationshttp

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
)

func (h *LegacyHandler) directorCreateClass(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Name string `json:"name"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	classroom, err := h.service.CreateClass(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		orgapp.CreateClassInput{Name: payload.Name},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"classroom": map[string]any{
			"classId":   classroom.ID,
			"className": classroom.Name,
		},
	})
}

func (h *LegacyHandler) directorUpdateClass(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Name string `json:"name"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	name := payload.Name
	classroom, err := h.service.UpdateClass(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		chi.URLParam(r, "classId"),
		orgapp.UpdateClassInput{Name: &name},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"classroom": map[string]any{
			"classId":   classroom.ID,
			"className": classroom.Name,
		},
	})
}

func (h *LegacyHandler) directorTeachers(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	var q orgdomain.DirectorTeacherQuery
	if limitStr := r.URL.Query().Get("limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			q.Limit = l
		}
	}
	if offsetStr := r.URL.Query().Get("offset"); offsetStr != "" {
		if off, err := strconv.Atoi(offsetStr); err == nil && off >= 0 {
			q.Offset = off
		}
	} else if pageStr := r.URL.Query().Get("page"); pageStr != "" {
		if p, err := strconv.Atoi(pageStr); err == nil && p > 1 && q.Limit > 0 {
			q.Offset = (p - 1) * q.Limit
		}
	}
	if aLimitStr := r.URL.Query().Get("assignmentLimit"); aLimitStr != "" {
		if al, err := strconv.Atoi(aLimitStr); err == nil && al > 0 {
			q.AssignmentLimit = al
		}
	}
	if aOffsetStr := r.URL.Query().Get("assignmentOffset"); aOffsetStr != "" {
		if aOff, err := strconv.Atoi(aOffsetStr); err == nil && aOff >= 0 {
			q.AssignmentOffset = aOff
		}
	}
	workspace, err := h.service.DirectorTeachers(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		q,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	teachers := make([]map[string]any, 0, len(workspace.Teachers))
	for _, teacher := range workspace.Teachers {
		teachers = append(teachers, map[string]any{
			"teacherId": teacher.TeacherID,
			"name":      teacher.Name,
			"email":     teacher.Email,
			"isActive":  teacher.Active,
		})
	}
	assignments := make([]map[string]any, 0, len(workspace.Assignments))
	for _, assignment := range workspace.Assignments {
		assignments = append(assignments, presentLegacyAssignment(assignment))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"teachers":         teachers,
		"assignments":      assignments,
		"totalTeachers":    workspace.TotalTeachers,
		"totalAssignments": workspace.TotalAssignments,
	})
}

func (h *LegacyHandler) directorUpsertAssignment(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		TeacherID string `json:"teacherId"`
		ClassID   string `json:"classId"`
		SubjectID string `json:"subjectId"`
		Status    string `json:"status"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	status, valid := legacyAssignmentStatus(payload.Status)
	if !valid {
		writeError(w, orgapp.ErrInvalidInput)
		return
	}
	assignment, err := h.service.UpsertAssignment(
		r.Context(),
		auth.User,
		chi.URLParam(r, "schoolId"),
		orgapp.UpsertAssignmentInput{
			TeacherID: payload.TeacherID,
			ClassID:   payload.ClassID,
			SubjectID: payload.SubjectID,
			Status:    status,
		},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"assignment": presentLegacyAssignment(assignment),
	})
}
