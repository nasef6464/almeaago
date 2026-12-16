package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

var (
	ErrInvalidInput      = errors.New("invalid assessment input")
	ErrForbidden         = errors.New("assessment operation forbidden")
	ErrQuestionsRequired = errors.New("assessment requires at least one question")
	// ErrReviewNotesRequired blocks rejecting an assessment without telling
	// its author what to fix.
	ErrReviewNotesRequired = errors.New("reviewer notes are required to reject an assessment")
	// ErrAuthorNotification means the rejection was saved but the in-app
	// notification to the author could not be delivered.
	ErrAuthorNotification = errors.New("assessment author notification failed")
	ErrWorkflow           = errors.New("invalid assessment workflow transition")
)

type Repository interface {
	Create(ctx context.Context, actorUserID string, write assessment.Write) (assessment.Assessment, error)
	Update(ctx context.Context, actorUserID, id string, expectedRevision int, write assessment.Write) (assessment.Assessment, error)
	Get(ctx context.Context, id string) (assessment.Assessment, error)
	List(ctx context.Context, query assessment.ListQuery) (assessment.Page, error)
	SetWorkflow(ctx context.Context, actorUserID, id string, expectedRevision int, status assessment.WorkflowStatus, notes string) (assessment.Assessment, error)
	SetPublication(ctx context.Context, actorUserID, id string, expectedRevision int, published bool) (assessment.Assessment, error)
	SetVisibility(ctx context.Context, actorUserID, id string, expectedRevision int, visible bool) (assessment.Assessment, error)
	CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error)
}

type SchoolAuthorizer interface {
	CanManageSchool(ctx context.Context, userID, schoolID string) (bool, error)
}

// AuthorNotifier delivers one in-app notification to a single user through
// the platform notification system. The idempotency key makes a repeated
// delivery of the same event reuse the first notification instead of
// duplicating it. It reports whether a notification actually reached the
// recipient (false when the account cannot receive one).
type AuthorNotifier interface {
	NotifyAssessmentAuthor(ctx context.Context, authorUserID, idempotencyKey, title, body string) (bool, error)
}

type Service struct {
	repo     Repository
	notifier AuthorNotifier
}

func NewService(repo Repository) *Service { return &Service{repo: repo} }

// WithAuthorNotifier wires the in-app notification port used when a review
// rejection must reach the assessment author.
func (s *Service) WithAuthorNotifier(notifier AuthorNotifier) *Service {
	s.notifier = notifier
	return s
}

func (s *Service) canManageSchool(ctx context.Context, actor identity.User, schoolID string) (bool, error) {
	if actor.HasRole(identity.RoleAdmin) {
		return true, nil
	}
	if !actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleSupervisor) {
		return false, nil
	}
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return false, nil
	}
	sa, ok := s.repo.(SchoolAuthorizer)
	if !ok {
		return false, nil
	}
	return sa.CanManageSchool(ctx, actor.ID, schoolID)
}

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
	if q.Page < 1 || q.Limit < 1 || q.Limit > 100 || len(q.Search) > 160 {
		return ErrInvalidInput
	}
	for _, id := range []string{q.PathID, q.SubjectID, q.OwnerSchoolID} {
		if id != "" && !validUUID(id) {
			return ErrInvalidInput
		}
	}
	if q.WorkflowStatus != "" && !assessment.ValidWorkflowStatus(q.WorkflowStatus) {
		return ErrInvalidInput
	}
	if q.NormalMode != "" && q.NormalMode != assessment.ModePractice && q.NormalMode != assessment.ModeExam {
		return ErrInvalidInput
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleSupervisor) {
		q.TeacherScopeUserID = actor.ID
	}
	return nil
}

func (s *Service) List(ctx context.Context, actor identity.User, q assessment.ListQuery) (assessment.Page, error) {
	if err := normalizeList(actor, &q); err != nil {
		return assessment.Page{}, err
	}
	if q.OwnedByMe {
		if !actor.HasRole(identity.RoleTeacher) || !validUUID(actor.ID) {
			return assessment.Page{}, ErrForbidden
		}
		if q.OwnerSchoolID != "" {
			return assessment.Page{}, ErrInvalidInput
		}
		q.TeacherScopeUserID = actor.ID
		return s.repo.List(ctx, q)
	}
	if !actor.HasRole(identity.RoleAdmin) && (actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)) {
		if q.OwnerSchoolID == "" {
			if actor.HasRole(identity.RoleTeacher) {
				q.TeacherScopeUserID = actor.ID
				return s.repo.List(ctx, q)
			}
			return assessment.Page{}, ErrForbidden
		}
		ok, err := s.canManageSchool(ctx, actor, q.OwnerSchoolID)
		if err != nil {
			return assessment.Page{}, err
		}
		if !ok {
			return assessment.Page{}, ErrForbidden
		}
	}
	return s.repo.List(ctx, q)
}
func (s *Service) Get(ctx context.Context, actor identity.User, id string) (assessment.Assessment, error) {
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleSupervisor) && !actor.HasRole(identity.RoleSchoolAdmin) {
		return assessment.Assessment{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if !validUUID(id) {
		return assessment.Assessment{}, ErrInvalidInput
	}
	a, err := s.repo.Get(ctx, id)
	if err != nil {
		return assessment.Assessment{}, err
	}
	if !actor.HasRole(identity.RoleAdmin) {
		if actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor) {
			if a.OwnerType == assessment.OwnerSchool {
				ok, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
				if err != nil {
					return assessment.Assessment{}, err
				}
				if ok {
					return a, nil
				}
			}
			if !actor.HasRole(identity.RoleTeacher) {
				return assessment.Assessment{}, ErrForbidden
			}
		}
		if actor.HasRole(identity.RoleTeacher) && (a.OwnerType == assessment.OwnerSchool || (a.OwnerUserID != actor.ID && a.AssignedTeacherID != actor.ID)) {
			return assessment.Assessment{}, ErrForbidden
		}
	}
	return a, nil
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
func (s *Service) Create(ctx context.Context, actor identity.User, w assessment.Write) (assessment.Assessment, error) {
	if err := s.normalizeWrite(ctx, actor, &w); err != nil {
		return assessment.Assessment{}, err
	}
	w.SchoolDraftSchoolID = strings.TrimSpace(w.SchoolDraftSchoolID)
	if w.SchoolDraftSchoolID != "" {
		if !actor.HasRole(identity.RoleTeacher) || w.OwnerType != assessment.OwnerTeacher || w.OwnerUserID != actor.ID {
			return assessment.Assessment{}, ErrForbidden
		}
		if !validUUID(w.SchoolDraftSchoolID) || !validUUID(w.Version.SubjectID) || w.Version.Kind != assessment.KindNormal || w.Version.AccessType != assessment.AccessPrivate {
			return assessment.Assessment{}, ErrInvalidInput
		}
		w.IsVisible = false
	}
	return s.repo.Create(ctx, actor.ID, w)
}
func (s *Service) Update(ctx context.Context, actor identity.User, id string, rev int, w assessment.Write) (assessment.Assessment, error) {
	if w.SchoolDraftSchoolID != "" {
		return assessment.Assessment{}, ErrInvalidInput
	}
	id = strings.TrimSpace(id)
	if !validUUID(id) || rev < 1 {
		return assessment.Assessment{}, ErrInvalidInput
	}
	current, err := s.Get(ctx, actor, id)
	if err != nil {
		return assessment.Assessment{}, err
	}
	if current.WorkflowStatus == assessment.WorkflowArchived {
		return assessment.Assessment{}, ErrWorkflow
	}
	if err := s.normalizeWrite(ctx, actor, &w); err != nil {
		return assessment.Assessment{}, err
	}
	w.Code = current.Code
	return s.repo.Update(ctx, actor.ID, id, rev, w)
}
func validTransition(from, to assessment.WorkflowStatus, admin bool) bool {
	if admin {
		switch from {
		case assessment.WorkflowDraft, assessment.WorkflowRejected:
			return to == assessment.WorkflowPendingReview || to == assessment.WorkflowArchived
		case assessment.WorkflowPendingReview:
			return to == assessment.WorkflowApproved || to == assessment.WorkflowRejected || to == assessment.WorkflowDraft || to == assessment.WorkflowArchived
		case assessment.WorkflowApproved:
			return to == assessment.WorkflowDraft || to == assessment.WorkflowArchived
		}
	}
	return (from == assessment.WorkflowDraft || from == assessment.WorkflowRejected) && to == assessment.WorkflowPendingReview || from == assessment.WorkflowPendingReview && to == assessment.WorkflowDraft
}

// WorkflowResult is the outcome of a workflow transition. AuthorNotified
// is true only when a rejection notification actually reached the author,
// so callers never claim a notification that did not happen.
type WorkflowResult struct {
	Assessment     assessment.Assessment
	AuthorNotified bool
}

func (s *Service) SetWorkflow(ctx context.Context, actor identity.User, id string, rev int, to assessment.WorkflowStatus, notes string) (assessment.Assessment, error) {
	result, err := s.SetWorkflowResult(ctx, actor, id, rev, to, notes)
	return result.Assessment, err
}

func (s *Service) SetWorkflowResult(ctx context.Context, actor identity.User, id string, rev int, to assessment.WorkflowStatus, notes string) (WorkflowResult, error) {
	id = strings.TrimSpace(id)
	if !validUUID(id) || rev < 1 || !assessment.ValidWorkflowStatus(to) || utf8.RuneCountInString(strings.TrimSpace(notes)) > 4000 {
		return WorkflowResult{}, ErrInvalidInput
	}
	a, err := s.Get(ctx, actor, id)
	if err != nil {
		return WorkflowResult{}, err
	}
	admin := actor.HasRole(identity.RoleAdmin)
	if !admin && a.OwnerType == assessment.OwnerSchool {
		ok, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
		if err != nil {
			return WorkflowResult{}, err
		}
		admin = ok
	}
	if !validTransition(a.WorkflowStatus, to, admin) {
		return WorkflowResult{}, ErrWorkflow
	}
	if to == assessment.WorkflowApproved && !admin {
		return WorkflowResult{}, ErrForbidden
	}
	if to == assessment.WorkflowRejected && strings.TrimSpace(notes) == "" {
		return WorkflowResult{}, ErrReviewNotesRequired
	}
	if (to == assessment.WorkflowPendingReview || to == assessment.WorkflowApproved) && len(a.Questions) == 0 {
		return WorkflowResult{}, ErrQuestionsRequired
	}
	updated, err := s.repo.SetWorkflow(ctx, actor.ID, id, rev, to, strings.TrimSpace(notes))
	if err != nil {
		return WorkflowResult{}, err
	}
	result := WorkflowResult{Assessment: updated}
	if to != assessment.WorkflowRejected {
		return result, nil
	}
	return s.notifyRejectionAuthor(ctx, updated, strings.TrimSpace(notes))
}

// notifyRejectionAuthor sends the single in-app rejection notification to
// the author only. The idempotency key binds assessment and revision, so
// resending after a delivery failure reuses the first notification if one
// was actually created and never duplicates it.
func (s *Service) notifyRejectionAuthor(ctx context.Context, a assessment.Assessment, notes string) (WorkflowResult, error) {
	result := WorkflowResult{Assessment: a}
	if s.notifier == nil {
		return result, nil
	}
	authorID := assessmentAuthorID(a)
	if authorID == "" {
		return result, nil
	}
	notified, err := s.notifier.NotifyAssessmentAuthor(
		ctx, authorID,
		fmt.Sprintf("assessment-review-rejected:%s:%d", a.ID, a.Revision),
		"رُفض اختبارك في المراجعة",
		rejectionNotificationBody(a.Version.Title, notes),
	)
	if err != nil {
		return result, fmt.Errorf("%w: %v", ErrAuthorNotification, err)
	}
	result.AuthorNotified = notified
	return result, nil
}

// ResendRejectionNotification retries only the author notification for an
// already-rejected assessment, without repeating the rejection. Only a
// reviewer who could reject (platform admin or school manager) may resend.
func (s *Service) ResendRejectionNotification(ctx context.Context, actor identity.User, id string) (WorkflowResult, error) {
	id = strings.TrimSpace(id)
	if !validUUID(id) {
		return WorkflowResult{}, ErrInvalidInput
	}
	a, err := s.Get(ctx, actor, id)
	if err != nil {
		return WorkflowResult{}, err
	}
	admin := actor.HasRole(identity.RoleAdmin)
	if !admin && a.OwnerType == assessment.OwnerSchool {
		ok, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
		if err != nil {
			return WorkflowResult{}, err
		}
		admin = ok
	}
	if !admin {
		return WorkflowResult{}, ErrForbidden
	}
	if a.WorkflowStatus != assessment.WorkflowRejected || strings.TrimSpace(a.ReviewerNotes) == "" {
		return WorkflowResult{}, ErrWorkflow
	}
	return s.notifyRejectionAuthor(ctx, a, strings.TrimSpace(a.ReviewerNotes))
}

// assessmentAuthorID resolves the single author a rejection notification
// belongs to: whoever created the assessment, falling back to the owning
// teacher, then the assigned teacher. Nobody else receives the notes.
func assessmentAuthorID(a assessment.Assessment) string {
	for _, id := range []string{a.CreatedBy, a.OwnerUserID, a.AssignedTeacherID} {
		if strings.TrimSpace(id) != "" {
			return strings.TrimSpace(id)
		}
	}
	return ""
}

// rejectionNotificationBody fits the stored notification body limit (4000
// characters); the full notes always remain readable in the editor.
func rejectionNotificationBody(title, notes string) string {
	body := fmt.Sprintf("رُفض اختبار «%s» في المراجعة.\nملاحظات المراجع: %s\nعدّل الاختبار بناءً على الملاحظات ثم أعد إرساله للمراجعة.", title, notes)
	if runes := []rune(body); len(runes) > 4000 {
		body = string(runes[:3999]) + "…"
	}
	return body
}
func (s *Service) SetPublication(ctx context.Context, actor identity.User, id string, rev int, published bool) (assessment.Assessment, error) {
	id = strings.TrimSpace(id)
	if !validUUID(id) || rev < 1 {
		return assessment.Assessment{}, ErrInvalidInput
	}
	a, err := s.Get(ctx, actor, id)
	if err != nil {
		return assessment.Assessment{}, err
	}
	allowed := actor.HasRole(identity.RoleAdmin)
	if !allowed && a.OwnerType == assessment.OwnerSchool {
		ok, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
		if err != nil {
			return assessment.Assessment{}, err
		}
		allowed = ok
	}
	if !allowed {
		return assessment.Assessment{}, ErrForbidden
	}
	if published {
		if a.WorkflowStatus != assessment.WorkflowApproved {
			return assessment.Assessment{}, ErrWorkflow
		}
		if err := validatePublishableShape(a); err != nil {
			return assessment.Assessment{}, err
		}
	}
	return s.repo.SetPublication(ctx, actor.ID, id, rev, published)
}

func validatePublishableShape(a assessment.Assessment) error {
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

type supervisorPublicationClassReader interface {
	SupervisorPublicationClasses(ctx context.Context, actor, school string) ([]assessment.PublicationClass, error)
}

func (s *Service) SupervisorPublicationClasses(ctx context.Context, actor identity.User, id string) ([]assessment.PublicationClass, error) {
	if !actor.HasRole(identity.RoleSupervisor) {
		return nil, ErrForbidden
	}
	a, err := s.Get(ctx, actor, id)
	if err != nil {
		return nil, err
	}
	if a.OwnerType != assessment.OwnerSchool || a.WorkflowStatus != assessment.WorkflowDraft || a.Version.AccessType != assessment.AccessPrivate {
		return nil, ErrForbidden
	}
	allowed, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrForbidden
	}
	reader, ok := s.repo.(supervisorPublicationClassReader)
	if !ok {
		return nil, ErrForbidden
	}
	return reader.SupervisorPublicationClasses(ctx, actor.ID, a.OwnerSchoolID)
}

type schoolDraftPublisher interface {
	PublishSchoolDraft(ctx context.Context, actor, id string, revision int, ownerType assessment.OwnerType, classes []string) error
}

// PublishSchoolDraft is a separate, explicitly targeted school journey. It does
// not give either role the generic approval or publication permissions.
func (s *Service) PublishSchoolDraft(ctx context.Context, actor identity.User, id string, rev int, classes []string) error {
	id = strings.TrimSpace(id)
	if !validUUID(id) || rev < 1 || len(classes) < 1 || len(classes) > 100 {
		return ErrInvalidInput
	}
	seen := make(map[string]bool, len(classes))
	for i, class := range classes {
		class = strings.TrimSpace(class)
		if !validUUID(class) || seen[class] {
			return ErrInvalidInput
		}
		seen[class] = true
		classes[i] = class
	}
	a, err := s.Get(ctx, actor, id)
	if err != nil {
		return err
	}
	switch a.OwnerType {
	case assessment.OwnerTeacher:
		if !actor.HasRole(identity.RoleTeacher) || a.OwnerUserID != actor.ID {
			return ErrForbidden
		}
	case assessment.OwnerSchool:
		if !actor.HasRole(identity.RoleSupervisor) {
			return ErrForbidden
		}
		allowed, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
		if err != nil {
			return err
		}
		if !allowed {
			return ErrForbidden
		}
	default:
		return ErrForbidden
	}
	if a.WorkflowStatus != assessment.WorkflowDraft || a.Version.AccessType != assessment.AccessPrivate {
		return ErrWorkflow
	}
	if err := validatePublishableShape(a); err != nil {
		return err
	}
	publisher, ok := s.repo.(schoolDraftPublisher)
	if !ok {
		return ErrForbidden
	}
	return publisher.PublishSchoolDraft(ctx, actor.ID, id, rev, a.OwnerType, classes)
}

func (s *Service) SetVisibility(ctx context.Context, actor identity.User, id string, rev int, visible bool) (assessment.Assessment, error) {
	id = strings.TrimSpace(id)
	if !validUUID(id) || rev < 1 {
		return assessment.Assessment{}, ErrInvalidInput
	}
	a, err := s.Get(ctx, actor, id)
	if err != nil {
		return assessment.Assessment{}, err
	}
	allowed := actor.HasRole(identity.RoleAdmin)
	if !allowed && a.OwnerType == assessment.OwnerSchool {
		ok, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
		if err != nil {
			return assessment.Assessment{}, err
		}
		allowed = ok
	}
	if !allowed {
		return assessment.Assessment{}, ErrForbidden
	}
	if a.WorkflowStatus == assessment.WorkflowArchived {
		return assessment.Assessment{}, ErrWorkflow
	}
	return s.repo.SetVisibility(ctx, actor.ID, a.ID, rev, visible)
}
