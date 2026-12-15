package application

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

var (
	ErrInvalidInput           = errors.New("invalid content input")
	ErrForbidden              = errors.New("content operation forbidden")
	ErrWorkflow               = errors.New("invalid content workflow transition")
	ErrCoursePurchaseRequired = errors.New("course purchase required")
	// ErrReviewNotesRequired blocks rejecting content without telling its
	// author what to fix.
	ErrReviewNotesRequired = errors.New("reviewer notes are required to reject content")
	// ErrAuthorNotification means the rejection was saved but the in-app
	// notification to the author could not be delivered.
	ErrAuthorNotification = errors.New("content author notification failed")
)

type Repository interface {
	GetTrainerScope(ctx context.Context, userID string) (content.TrainerScope, error)
	SetTrainerScope(ctx context.Context, actorUserID, userID string, pathIDs, subjectIDs []string) (content.TrainerScope, error)
	CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error)

	CreateCourse(ctx context.Context, actorUserID string, write content.CourseWrite) (content.Course, error)
	UpdateCourse(ctx context.Context, actorUserID, courseID string, expectedRevision int, write content.CourseWrite) (content.Course, error)
	SetCourseWorkflow(ctx context.Context, actorUserID, courseID string, expectedRevision int, status content.WorkflowStatus, reviewerNotes string) (content.Course, error)
	SetCoursePublication(ctx context.Context, actorUserID, courseID string, expectedRevision int, published bool) (content.Course, error)
	GetCourse(ctx context.Context, courseID string) (content.Course, error)
	ListCourses(ctx context.Context, query content.ListQuery) (content.CoursePage, error)
	EnrollFreeCourse(ctx context.Context, userID, courseID string) (content.CourseEnrollmentResponse, error)
	CreateCourseModule(ctx context.Context, actorUserID, courseID string, expectedRevision int, title, description string, sortOrder int) (content.CourseModule, int, error)
	UpdateCourseModule(ctx context.Context, actorUserID, courseID, moduleID string, expectedRevision int, title, description, status string, sortOrder int) (content.CourseModule, int, error)
	ListCourseModules(ctx context.Context, courseID string) ([]content.CourseModule, error)
	PlaceCourseLesson(ctx context.Context, actorUserID, courseID, moduleID, lessonID string, expectedRevision, sortOrder int, preview bool) (int, error)
	RemoveCourseLesson(ctx context.Context, actorUserID, courseID, moduleID, lessonID string, expectedRevision int) (int, error)

	CreateLesson(ctx context.Context, actorUserID string, write content.LessonWrite) (content.Lesson, error)
	UpdateLesson(ctx context.Context, actorUserID, lessonID string, expectedRevision int, write content.LessonWrite) (content.Lesson, error)
	SetLessonWorkflow(ctx context.Context, actorUserID, lessonID string, expectedRevision int, status content.WorkflowStatus, reviewerNotes string) (content.Lesson, error)
	GetLesson(ctx context.Context, lessonID string) (content.Lesson, error)
	ListLessons(ctx context.Context, query content.ListQuery) (content.LessonPage, error)

	CreateLibraryItem(ctx context.Context, actorUserID string, write content.LibraryWrite) (content.LibraryItem, error)
	UpdateLibraryItem(ctx context.Context, actorUserID, itemID string, expectedRevision int, write content.LibraryWrite) (content.LibraryItem, error)
	SetLibraryWorkflow(ctx context.Context, actorUserID, itemID string, expectedRevision int, status content.WorkflowStatus, reviewerNotes string) (content.LibraryItem, error)
	GetLibraryItem(ctx context.Context, itemID string) (content.LibraryItem, error)
	ListLibraryItems(ctx context.Context, query content.ListQuery) (content.LibraryPage, error)

	CreateTopic(ctx context.Context, actorUserID string, write content.TopicWrite) (content.FoundationTopic, error)
	UpdateTopic(ctx context.Context, actorUserID, topicID string, expectedRevision int, write content.TopicWrite) (content.FoundationTopic, error)
	GetTopic(ctx context.Context, topicID string) (content.FoundationTopic, error)
	ListTopics(ctx context.Context, query content.TopicQuery) (content.TopicPage, error)
	ListTopicPlacements(ctx context.Context, topicID string) (content.FoundationPlacements, error)
	LinkTopicLesson(ctx context.Context, actorUserID, topicID, lessonID string, expectedRevision, sortOrder int) (int, error)
	UnlinkTopicLesson(ctx context.Context, actorUserID, topicID, lessonID string, expectedRevision int) (int, error)
	LinkTopicLibrary(ctx context.Context, actorUserID, topicID, itemID string, expectedRevision, sortOrder int) (int, error)
	UnlinkTopicLibrary(ctx context.Context, actorUserID, topicID, itemID string, expectedRevision int) (int, error)

	GetLearningSpace(ctx context.Context, pathID, subjectID string, limit int) (content.LearningSpace, error)
	GetLearnerCourse(ctx context.Context, courseID string) (content.LearnerCourse, error)
	GetLearnerCourseLesson(ctx context.Context, courseID, lessonID string) (content.LearnerLessonDetail, error)
	GetLearnerTopic(ctx context.Context, topicID string) (content.LearnerTopic, error)
}

type MediaPresigner interface {
	PresignGet(ctx context.Context, assetID string, expires time.Duration) (string, error)
}

// AuthorNotifier delivers one in-app notification to a single user through
// the platform notification system. The idempotency key makes a repeated
// delivery of the same event reuse the first notification instead of
// duplicating it. It reports whether a notification actually reached the
// recipient (false when the account cannot receive one).
type AuthorNotifier interface {
	NotifyAuthor(ctx context.Context, authorUserID, idempotencyKey, title, body string) (bool, error)
}

type Service struct {
	repo           Repository
	authorScope    AuthorScope
	courseAccess   CourseAccessResolver
	mediaPresigner MediaPresigner
	notifier       AuthorNotifier
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo, authorScope: repo}
}

func NewServiceWithAuthorScope(repo Repository, scope AuthorScope, access ...CourseAccessResolver) *Service {
	service := &Service{repo: repo, authorScope: scope}
	if len(access) > 0 {
		service.courseAccess = access[0]
	}
	return service
}

func (s *Service) WithMediaPresigner(presigner MediaPresigner) *Service {
	s.mediaPresigner = presigner
	return s
}

// WithAuthorNotifier wires the in-app notification port used when a review
// rejection must reach the content author.
func (s *Service) WithAuthorNotifier(notifier AuthorNotifier) *Service {
	s.notifier = notifier
	return s
}

// Workflow results report AuthorNotified only when a rejection
// notification actually reached the author, so callers never claim a
// notification that did not happen.
type CourseWorkflowResult struct {
	Course         content.Course
	AuthorNotified bool
}

type LessonWorkflowResult struct {
	Lesson         content.Lesson
	AuthorNotified bool
}

type LibraryWorkflowResult struct {
	Item           content.LibraryItem
	AuthorNotified bool
}

// notifyRejectionAuthor sends the single in-app rejection notification to
// the author only. The idempotency key binds the entity kind, id and the
// revision the rejection produced, so resending the same rejection reuses
// the first notification instead of duplicating it.
func (s *Service) notifyRejectionAuthor(ctx context.Context, kind, rejectedLabel, id string, revision int, title, notes, createdBy, ownerUserID, assignedTeacherID string) (bool, error) {
	if s.notifier == nil {
		return false, nil
	}
	authorID := ""
	for _, candidate := range []string{createdBy, ownerUserID, assignedTeacherID} {
		if strings.TrimSpace(candidate) != "" {
			authorID = strings.TrimSpace(candidate)
			break
		}
	}
	if authorID == "" {
		return false, nil
	}
	body := fmt.Sprintf("%s «%s» في المراجعة.\nملاحظات المراجع: %s\nعدّل المحتوى بناءً على الملاحظات ثم أعد إرساله للمراجعة.", rejectedLabel, title, notes)
	if runes := []rune(body); len(runes) > 4000 {
		body = string(runes[:3999]) + "…"
	}
	notified, err := s.notifier.NotifyAuthor(
		ctx, authorID,
		fmt.Sprintf("%s:%s:%d", kind, id, revision),
		rejectedLabel+" في المراجعة",
		body,
	)
	if err != nil {
		return false, fmt.Errorf("%w: %v", ErrAuthorNotification, err)
	}
	return notified, nil
}

func normalizeOwner(actor identity.User, ownerType *content.OwnerType, ownerUserID, ownerSchoolID, assignedTeacherID *string) error {
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		*ownerType = content.OwnerTeacher
		*ownerUserID = actor.ID
		*ownerSchoolID = ""
		*assignedTeacherID = actor.ID
		return nil
	}
	if !actor.HasRole(identity.RoleAdmin) {
		return ErrForbidden
	}
	if *ownerType == "" {
		*ownerType = content.OwnerPlatform
	}
	switch *ownerType {
	case content.OwnerPlatform:
		*ownerUserID, *ownerSchoolID = "", ""
	case content.OwnerTeacher:
		if *ownerUserID == "" {
			return ErrInvalidInput
		}
		*ownerSchoolID = ""
	case content.OwnerSchool:
		if *ownerSchoolID == "" {
			return ErrInvalidInput
		}
		*ownerUserID = ""
	default:
		return ErrInvalidInput
	}
	return nil
}

func (s *Service) requireAuthorScope(ctx context.Context, actor identity.User, pathID, subjectID string) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if !actor.HasRole(identity.RoleTeacher) {
		return ErrForbidden
	}
	if s.authorScope == nil {
		return ErrForbidden
	}
	ok, err := s.authorScope.CanAuthor(ctx, actor.ID, strings.TrimSpace(pathID), strings.TrimSpace(subjectID))
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}
	return nil
}

func (s *Service) validateTeacherWriteScope(
	ctx context.Context,
	pathID string,
	subjectID string,
	ownerType content.OwnerType,
	ownerUserID string,
	assignedTeacherID string,
) error {
	if s.authorScope == nil {
		return content.ErrConflict
	}
	seen := map[string]struct{}{}
	validate := func(userID string) error {
		userID = strings.TrimSpace(userID)
		if userID == "" {
			return content.ErrConflict
		}
		if _, ok := seen[userID]; ok {
			return nil
		}
		seen[userID] = struct{}{}
		ok, err := s.authorScope.CanAuthor(ctx, userID, strings.TrimSpace(pathID), strings.TrimSpace(subjectID))
		if err != nil {
			return err
		}
		if !ok {
			return content.ErrConflict
		}
		return nil
	}
	if ownerType == content.OwnerTeacher {
		if err := validate(ownerUserID); err != nil {
			return err
		}
	}
	if strings.TrimSpace(assignedTeacherID) != "" {
		if err := validate(assignedTeacherID); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) prepareTeacherListScope(
	ctx context.Context,
	actor identity.User,
	query *content.ListQuery,
) error {
	if !actor.HasRole(identity.RoleTeacher) || actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if query.PathID == "" || query.SubjectID == "" {
		return nil
	}
	if err := s.requireAuthorScope(ctx, actor, query.PathID, query.SubjectID); err != nil {
		return err
	}
	query.TeacherScopePrevalidated = true
	return nil
}

func normalizeList(actor identity.User, query *content.ListQuery) error {
	if !isStaff(actor) {
		return ErrForbidden
	}
	if query.Page == 0 {
		query.Page = 1
	}
	if query.Limit == 0 {
		query.Limit = 50
	}
	query.PathID, query.SubjectID, query.Search = strings.TrimSpace(query.PathID), strings.TrimSpace(query.SubjectID), strings.TrimSpace(query.Search)
	if query.Page < 1 || query.Limit < 1 || query.Limit > 100 || len(query.Search) > 160 {
		return ErrInvalidInput
	}
	if query.WorkflowStatus != "" && !content.ValidWorkflowStatus(query.WorkflowStatus) {
		return ErrInvalidInput
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		query.TeacherScopeUserID = actor.ID
	}
	return nil
}

func validateWorkflowInput(input WorkflowInput) error {
	if input.ExpectedRevision < 1 || !content.ValidWorkflowStatus(input.Status) || utf8.RuneCountInString(strings.TrimSpace(input.ReviewerNotes)) > 4000 {
		return ErrInvalidInput
	}
	// Nobody may reject silently: the author must be told what to fix.
	if input.Status == content.WorkflowRejected && strings.TrimSpace(input.ReviewerNotes) == "" {
		return ErrReviewNotesRequired
	}
	return nil
}

func authorizeWorkflow(actor identity.User, ownerType content.OwnerType, ownerUserID, assignedTeacherID string, from, to content.WorkflowStatus) error {
	if from == content.WorkflowArchived {
		return ErrWorkflow
	}
	if actor.HasRole(identity.RoleAdmin) {
		if !validAdminTransition(from, to) {
			return ErrWorkflow
		}
		return nil
	}
	if !actor.HasRole(identity.RoleTeacher) || !canEdit(actor, ownerType, ownerUserID, assignedTeacherID) {
		return ErrForbidden
	}
	allowed := (from == content.WorkflowDraft || from == content.WorkflowRejected) && to == content.WorkflowPendingReview
	allowed = allowed || (from == content.WorkflowPendingReview && to == content.WorkflowDraft)
	if !allowed {
		return ErrWorkflow
	}
	return nil
}

func validAdminTransition(from, to content.WorkflowStatus) bool {
	switch from {
	case content.WorkflowDraft, content.WorkflowRejected:
		return to == content.WorkflowPendingReview || to == content.WorkflowArchived
	case content.WorkflowPendingReview:
		return to == content.WorkflowApproved || to == content.WorkflowRejected || to == content.WorkflowDraft || to == content.WorkflowArchived
	case content.WorkflowApproved:
		return to == content.WorkflowDraft || to == content.WorkflowArchived
	default:
		return false
	}
}

func canEdit(actor identity.User, ownerType content.OwnerType, ownerUserID, assignedTeacherID string) bool {
	if actor.HasRole(identity.RoleAdmin) {
		return true
	}
	if !actor.HasRole(identity.RoleTeacher) {
		return false
	}
	return (ownerType == content.OwnerTeacher && ownerUserID == actor.ID) || assignedTeacherID == actor.ID
}

func isStaff(actor identity.User) bool {
	return actor.HasRole(identity.RoleAdmin) || actor.HasRole(identity.RoleTeacher)
}

func normalizeIDs(values []string) []string {
	result := make([]string, 0, len(values))
	seen := make(map[string]struct{}, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		result = append(result, value)
	}
	return result
}

func normalizeJSON(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return json.RawMessage(`{}`)
	}
	if !json.Valid(raw) {
		return nil
	}
	return raw
}

func boolDefault(value *bool, fallback bool) bool {
	if value == nil {
		return fallback
	}
	return *value
}

func (s *Service) EnrollFreeCourse(ctx context.Context, actor identity.User, courseID string) (content.CourseEnrollmentResponse, error) {
	if strings.TrimSpace(actor.ID) == "" {
		return content.CourseEnrollmentResponse{}, ErrForbidden
	}
	courseID = strings.TrimSpace(courseID)
	if !uuidPattern.MatchString(courseID) {
		return content.CourseEnrollmentResponse{}, ErrInvalidInput
	}
	return s.repo.EnrollFreeCourse(ctx, actor.ID, courseID)
}
