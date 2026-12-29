package application

import (
	"context"
	"strings"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func validUUID(value string) bool {
	if len(value) != 36 || value[8] != '-' || value[13] != '-' || value[18] != '-' || value[23] != '-' {
		return false
	}
	for i, ch := range value {
		if i == 8 || i == 13 || i == 18 || i == 23 {
			continue
		}
		if !((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')) {
			return false
		}
	}
	return true
}

func normalizeList(actor identity.User, q *assessment.ListQuery) error {
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleSupervisor) && !actor.HasRole(identity.RoleSchoolAdmin) {
		return ErrForbidden
	}
	if q.Page == 0 {
		q.Page = 1
	}
	if q.Limit == 0 {
		q.Limit = 50
	}
	q.PathID = strings.TrimSpace(q.PathID)
	q.SubjectID = strings.TrimSpace(q.SubjectID)
	q.Search = strings.TrimSpace(q.Search)
	q.OwnerSchoolID = strings.TrimSpace(q.OwnerSchoolID)
	q.ClassID = strings.TrimSpace(q.ClassID)
	if q.ClassID != "" && q.OwnerSchoolID == "" {
		return ErrInvalidInput
	}
	if q.Page < 1 || q.Limit < 1 || q.Limit > 100 || len(q.Search) > 160 {
		return ErrInvalidInput
	}
	for _, id := range []string{q.PathID, q.SubjectID, q.OwnerSchoolID, q.ClassID} {
		if id != "" && !validUUID(id) {
			return ErrInvalidInput
		}
	}
	if q.WorkflowStatus != "" && !assessment.ValidWorkflowStatus(q.WorkflowStatus) {
		return ErrInvalidInput
	}
	if q.Kind != "" && q.Kind != assessment.KindNormal && q.Kind != assessment.KindMock {
		return ErrInvalidInput
	}
	q.MockCategory = strings.TrimSpace(q.MockCategory)
	if q.MockCategory != "" && ((q.Kind != "" && q.Kind != assessment.KindMock) || (q.MockCategory != "qudrat" && q.MockCategory != "tahsili" && q.MockCategory != "specialized") || q.NormalMode != "") {
		return ErrInvalidInput
	}
	if q.NormalMode != "" && q.NormalMode != assessment.ModePractice && q.NormalMode != assessment.ModeExam {
		return ErrInvalidInput
	}
	if actor.HasRole(identity.RoleSupervisor) && !actor.HasRole(identity.RoleAdmin) {
		q.SupervisorScopeUserID = actor.ID
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleSupervisor) {
		q.TeacherScopeUserID = actor.ID
	}
	return nil
}

func (s *Service) normalizeWrite(ctx context.Context, actor identity.User, w *assessment.Write) error {
	ids, sourceError := assessment.CollectionSourceIDs(w.Version.Presentation)
	if sourceError != nil {
		return ErrInvalidInput
	}
	mix, mixError := assessment.ReadCollectionMix(w.Version.Presentation, ids)
	if mixError != nil || (mix != nil && mix.Count != len(w.Questions)) {
		return assessment.ErrInvalidCollectionSource
	}
	if len(ids) > 0 && (!actor.HasRole(identity.RoleAdmin) || w.OwnerType != assessment.OwnerPlatform) {
		return ErrForbidden
	}
	w.Code = strings.TrimSpace(w.Code)
	w.OwnerUserID = strings.TrimSpace(w.OwnerUserID)
	w.OwnerSchoolID = strings.TrimSpace(w.OwnerSchoolID)
	w.AssignedTeacherID = strings.TrimSpace(w.AssignedTeacherID)
	w.Version.Title = strings.TrimSpace(w.Version.Title)
	w.Version.PathID = strings.TrimSpace(w.Version.PathID)
	w.Version.SubjectID = strings.TrimSpace(w.Version.SubjectID)
	if w.Version.PracticeFeedbackMode == "" {
		w.Version.PracticeFeedbackMode = assessment.PracticeFeedbackAfterSubmission
	}
	switch w.Version.PracticeFeedbackMode {
	case assessment.PracticeFeedbackAfterSubmission:
	case assessment.PracticeFeedbackAfterAnswer:
		if w.Version.Kind != assessment.KindNormal || w.Version.NormalMode != assessment.ModePractice {
			return ErrInvalidInput
		}
	default:
		return ErrInvalidInput
	}
	fullProfile, profileErr := readFullQudratProfile(w.Version.Presentation)
	if profileErr != nil || (fullProfile && (w.Version.Kind != assessment.KindMock || w.Version.MockCategory != "qudrat" || w.Version.SubjectID != "")) {
		return ErrInvalidInput
	}
	if w.Version.AccessType == "" {
		w.Version.AccessType = assessment.AccessFree
	}
	if !assessment.ValidAccessType(w.Version.AccessType) {
		return ErrInvalidInput
	}
	if w.Code == "" || !validUUID(w.Version.PathID) || (w.Version.SubjectID != "" && !validUUID(w.Version.SubjectID)) || w.Version.Title == "" || len(w.Code) > 120 || len(w.Version.Title) > 240 || len(w.Version.Description) > 8000 || len(w.Sections) > 100 || len(w.Questions) > 500 {
		return ErrInvalidInput
	}
	if actor.HasRole(identity.RoleAdmin) {
		// Platform admins can author any owner type.
	} else if (actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)) && w.OwnerType == assessment.OwnerSchool {
		if !validUUID(w.OwnerSchoolID) {
			return ErrInvalidInput
		}
		ok, err := s.canManageSchool(ctx, actor, w.OwnerSchoolID)
		if err != nil {
			return err
		}
		if !ok {
			return ErrForbidden
		}
	} else if actor.HasRole(identity.RoleTeacher) {
		ok, err := s.repo.CanAuthor(ctx, actor.ID, w.Version.PathID, w.Version.SubjectID)
		if err != nil {
			return err
		}
		if !ok {
			return ErrForbidden
		}
		w.OwnerType = assessment.OwnerTeacher
		w.OwnerUserID = actor.ID
		w.OwnerSchoolID = ""
		w.AssignedTeacherID = actor.ID
	} else {
		return ErrForbidden
	}
	if !assessment.ValidOwnerType(w.OwnerType) {
		return ErrInvalidInput
	}
	if w.OwnerType == assessment.OwnerPlatform {
		w.OwnerUserID = ""
		w.OwnerSchoolID = ""
	}
	if w.OwnerType == assessment.OwnerTeacher && !validUUID(w.OwnerUserID) {
		return ErrInvalidInput
	}
	if w.OwnerType == assessment.OwnerSchool {
		if !validUUID(w.OwnerSchoolID) {
			return ErrInvalidInput
		}
		w.OwnerUserID = ""
		w.AssignedTeacherID = ""
	}
	if w.AssignedTeacherID != "" && !validUUID(w.AssignedTeacherID) {
		return ErrInvalidInput
	}
	if w.Version.MaxAttempts < 1 || w.Version.MaxAttempts > 100 || w.Version.PassingScore < 0 || w.Version.PassingScore > 100 {
		return ErrInvalidInput
	}
	seen := map[string]bool{}
	sections := map[string]bool{}
	checkedSubjects := map[string]bool{w.Version.SubjectID: true}
	for i := range w.Sections {
		sec := &w.Sections[i]
		sec.ID = strings.TrimSpace(sec.ID)
		sec.SubjectID = strings.TrimSpace(sec.SubjectID)
		if strings.TrimSpace(sec.Title) == "" || sec.SortOrder < 0 {
			return ErrInvalidInput
		}
		if sec.SubjectID != "" && !validUUID(sec.SubjectID) {
			return ErrInvalidInput
		}
		// A subject-only trainer cannot use a mock's base subject as a
		// grant to author sections from other subjects. A path-only mock
		// already required a path-wide grant in the base CanAuthor check.
		if !actor.HasRole(identity.RoleAdmin) && actor.HasRole(identity.RoleTeacher) && w.OwnerType == assessment.OwnerTeacher && w.Version.SubjectID != "" && sec.SubjectID != "" && !checkedSubjects[sec.SubjectID] {
			ok, err := s.repo.CanAuthor(ctx, actor.ID, w.Version.PathID, sec.SubjectID)
			if err != nil {
				return err
			}
			if !ok {
				return ErrForbidden
			}
			checkedSubjects[sec.SubjectID] = true
		}
		if sec.ID != "" {
			if !validUUID(sec.ID) || sections[sec.ID] {
				return ErrInvalidInput
			}
			sections[sec.ID] = true
		}
	}
	for i := range w.Questions {
		q := &w.Questions[i]
		q.QuestionID = strings.TrimSpace(q.QuestionID)
		q.SectionID = strings.TrimSpace(q.SectionID)
		if !validUUID(q.QuestionID) || q.QuestionVersion < 1 || q.Points <= 0 || q.SortOrder < 0 || seen[q.QuestionID] {
			return ErrInvalidInput
		}
		seen[q.QuestionID] = true
		if q.SectionID != "" && (!validUUID(q.SectionID) || !sections[q.SectionID]) {
			return ErrInvalidInput
		}
	}
	return nil
}

func validatePublishableShape(a assessment.Assessment) error {
	if err := validateFullQudratShape(a); err != nil {
		return err
	}
	if len(a.Questions) == 0 {
		return ErrWorkflow
	}
	if a.Version.Kind == assessment.KindMock && a.Version.MockPresentationMode != "flexible" && a.Version.MockStrictSectionLock != nil && *a.Version.MockStrictSectionLock {
		if len(a.Sections) == 0 {
			return ErrWorkflow
		}
		counts := make(map[string]int, len(a.Sections))
		for _, section := range a.Sections {
			if section.ID == "" {
				return ErrWorkflow
			}
			counts[section.ID] = 0
		}
		for _, question := range a.Questions {
			if _, ok := counts[question.SectionID]; !ok {
				return ErrWorkflow
			}
			counts[question.SectionID]++
		}
		for _, count := range counts {
			if count == 0 {
				return ErrWorkflow
			}
		}
	}
	return nil
}
