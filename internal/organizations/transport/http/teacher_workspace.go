package organizationshttp

import (
	"net/http"

	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
)

type teacherWorkspaceResponse struct {
	Personas struct {
		PlatformTrainer bool `json:"platformTrainer"`
		SchoolTeacher   bool `json:"schoolTeacher"`
	} `json:"personas"`
	Schools []teacherWorkspaceSchoolResponse `json:"schools"`
}

type teacherWorkspaceSchoolResponse struct {
	SchoolID    string                               `json:"schoolId"`
	SchoolName  string                               `json:"schoolName"`
	Source      string                               `json:"source"`
	Modules     []string                             `json:"modules"`
	Assignments []teacherWorkspaceAssignmentResponse `json:"assignments"`
}

type teacherWorkspaceAssignmentResponse struct {
	AssignmentID string `json:"assignmentId"`
	ClassID      string `json:"classId"`
	ClassName    string `json:"className"`
	SubjectID    string `json:"subjectId"`
	SubjectName  string `json:"subjectName"`
	StudentCount int    `json:"studentCount"`
}

func (h *Handler) teacherWorkspace(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	workspace, err := h.service.TeacherWorkspace(r.Context(), auth.User)
	if err != nil {
		writeError(w, err)
		return
	}

	response := teacherWorkspaceResponse{
		Schools: make([]teacherWorkspaceSchoolResponse, 0, len(workspace.Schools)),
	}
	// Platform-trainer scope is resolved through Content's canonical contract; it is
	// never inferred from school membership or Organizations assignments.
	response.Personas.PlatformTrainer = workspace.PlatformTrainer
	response.Personas.SchoolTeacher = len(workspace.Schools) > 0

	for _, school := range workspace.Schools {
		response.Schools = append(response.Schools, presentTeacherWorkspaceSchool(school))
	}
	writeJSON(w, http.StatusOK, response)
}

func presentTeacherWorkspaceSchool(school orgdomain.TeacherWorkspaceSchool) teacherWorkspaceSchoolResponse {
	assignments := make([]teacherWorkspaceAssignmentResponse, 0, len(school.Assignments))
	for _, assignment := range school.Assignments {
		assignments = append(assignments, teacherWorkspaceAssignmentResponse{
			AssignmentID: assignment.AssignmentID,
			ClassID:      assignment.ClassID,
			ClassName:    assignment.ClassName,
			SubjectID:    assignment.SubjectID,
			SubjectName:  assignment.SubjectName,
			StudentCount: assignment.StudentCount,
		})
	}
	return teacherWorkspaceSchoolResponse{
		SchoolID:    school.SchoolID,
		SchoolName:  school.SchoolName,
		Source:      school.Source,
		Modules:     append([]string{}, school.Modules...),
		Assignments: assignments,
	}
}
