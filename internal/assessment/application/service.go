package application

import (
	"context"
	"errors"
	"strings"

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
	// A non-admin may edit only within the ownership/assignment already
	// authorized by Get. The creation normalizer must not transfer that
	// ownership to the editor or accept a different school from the payload.
	keepOwner := !actor.HasRole(identity.RoleAdmin)
	if keepOwner {
		w.OwnerType, w.OwnerUserID, w.OwnerSchoolID, w.AssignedTeacherID = current.OwnerType, current.OwnerUserID, current.OwnerSchoolID, current.AssignedTeacherID
	}
	if err := s.normalizeWrite(ctx, actor, &w); err != nil {
		return assessment.Assessment{}, err
	}
	w.ReferenceTeacherID = ""
	if keepOwner {
		if actor.HasRole(identity.RoleTeacher) && current.OwnerType != assessment.OwnerSchool && (current.OwnerType != assessment.OwnerTeacher || current.OwnerUserID != actor.ID) {
			// Assigned staff cannot widen their question-bank access by editing
			// under another owner's reference policy.
			w.ReferenceTeacherID = actor.ID
		}
		w.OwnerType, w.OwnerUserID, w.OwnerSchoolID, w.AssignedTeacherID = current.OwnerType, current.OwnerUserID, current.OwnerSchoolID, current.AssignedTeacherID
	}
	w.Code = current.Code
	return s.repo.Update(ctx, actor.ID, id, rev, w)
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
	if a.SchoolDraftSchoolID != "" && published && !a.IsPublished {
		return assessment.Assessment{}, ErrWorkflow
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
		if a.Revision != rev {
			return assessment.Assessment{}, assessment.ErrConflict
		}
		if a.WorkflowStatus != assessment.WorkflowApproved {
			return assessment.Assessment{}, ErrWorkflow
		}
		if err := validatePublishableShape(a); err != nil {
			return assessment.Assessment{}, err
		}
	}
	return s.repo.SetPublication(ctx, actor.ID, id, rev, published)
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
	if a.SchoolDraftSchoolID != "" && visible && !a.IsPublished {
		return assessment.Assessment{}, ErrWorkflow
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
