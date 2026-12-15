package application

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

var (
	ErrInvalidInput    = errors.New("invalid question input")
	ErrForbidden       = errors.New("question operation forbidden")
	ErrVersionConflict = errors.New("question version conflict")
	ErrWorkflow        = errors.New("invalid question workflow transition")
	// ErrReviewNotesRequired blocks rejecting a question without telling
	// its author what to fix, for every reviewer role.
	ErrReviewNotesRequired = errors.New("reviewer notes are required to reject a question")
	// ErrAuthorNotification means the rejection was saved but the in-app
	// notification to the author could not be delivered.
	ErrAuthorNotification = errors.New("question author notification failed")
)

type Repository interface {
	Create(ctx context.Context, actorUserID string, command question.CreateCommand) (question.Question, error)
	AppendVersion(ctx context.Context, actorUserID, questionID string, expectedCurrentVersion int, command question.VersionCommand) (question.Question, error)
	SetWorkflow(ctx context.Context, actorUserID, questionID string, expectedCurrentVersion int, status question.WorkflowStatus, reviewerNotes string) (question.Question, error)
	Get(ctx context.Context, questionID string) (question.Question, error)
	List(ctx context.Context, query question.ListQuery) (question.QuestionPage, error)
	Coverage(ctx context.Context, query question.CoverageQuery) (question.Coverage, error)
}

type AuthorScope interface {
	CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error)
}

type ReviewerScope interface {
	CanReviewQuestions(ctx context.Context, userID, pathID, subjectID string) (bool, error)
}

type AssignmentRepository interface {
	SetAssignment(ctx context.Context, actorUserID, questionID, assignedTeacherID, assignedReviewerID string) (question.Question, error)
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
	NotifyAuthor(ctx context.Context, authorUserID, idempotencyKey, title, body string) (bool, error)
}

type Service struct {
	repo          Repository
	scope         AuthorScope
	reviewerScope ReviewerScope
	notifier      AuthorNotifier
}

func NewService(repo Repository) *Service { return &Service{repo: repo} }

func NewServiceWithAuthorScope(repo Repository, scope AuthorScope) *Service {
	return &Service{repo: repo, scope: scope}
}

func (s *Service) WithReviewerScope(scope ReviewerScope) *Service {
	s.reviewerScope = scope
	return s
}

// WithAuthorNotifier wires the in-app notification port used when a review
// rejection must reach the question author.
func (s *Service) WithAuthorNotifier(notifier AuthorNotifier) *Service {
	s.notifier = notifier
	return s
}

func (s *Service) requireAuthorScope(ctx context.Context, actor identity.User, pathID, subjectID string) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if !actor.HasRole(identity.RoleTeacher) || s.scope == nil {
		return ErrForbidden
	}
	ok, err := s.scope.CanAuthor(ctx, actor.ID, pathID, subjectID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}
	return nil
}

func (s *Service) requireSchoolScope(ctx context.Context, actor identity.User, schoolID string) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if !actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleSupervisor) {
		return ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if !validUUID(schoolID) {
		return ErrForbidden
	}
	auth, ok := s.repo.(SchoolAuthorizer)
	if !ok {
		return ErrForbidden
	}
	allowed, err := auth.CanManageSchool(ctx, actor.ID, schoolID)
	if err != nil {
		return err
	}
	if !allowed {
		return ErrForbidden
	}
	return nil
}

func (s *Service) validateAssignedTeacherScope(ctx context.Context, userID, pathID, subjectID string) error {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil
	}
	if s.scope == nil {
		return question.ErrConflict
	}
	ok, err := s.scope.CanAuthor(ctx, userID, pathID, subjectID)
	if err != nil {
		return err
	}
	if !ok {
		return question.ErrConflict
	}
	return nil
}

func (s *Service) canReview(ctx context.Context, userID, pathID, subjectID string) (bool, error) {
	if s.reviewerScope != nil {
		return s.reviewerScope.CanReviewQuestions(ctx, userID, pathID, subjectID)
	}
	if s.scope != nil {
		return s.scope.CanAuthor(ctx, userID, pathID, subjectID)
	}
	return false, nil
}

func (s *Service) validateAssignedReviewerScope(ctx context.Context, userID, pathID, subjectID string) error {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil
	}
	ok, err := s.canReview(ctx, userID, pathID, subjectID)
	if err != nil {
		return err
	}
	if !ok {
		return question.ErrConflict
	}
	return nil
}

type OptionInput struct {
	Text    string `json:"text"`
	AssetID string `json:"assetId"`
}

type SkillLinkInput struct {
	SkillID      string                `json:"skillId"`
	RelationType question.RelationType `json:"relationType"`
}

type VersionInput struct {
	PathID                 string                `json:"pathId"`
	SubjectID              string                `json:"subjectId"`
	QuestionType           question.QuestionType `json:"type"`
	TextContent            string                `json:"text"`
	ImageAssetID           string                `json:"imageAssetId"`
	ImageAlt               string                `json:"imageAlt"`
	OptionsEmbeddedInImage bool                  `json:"optionsEmbeddedInImage"`
	CorrectOptionIndex     *int                  `json:"correctOptionIndex"`
	Explanation            string                `json:"explanation"`
	Hint                   string                `json:"hint"`
	SolvingStrategy        string                `json:"solvingStrategy"`
	VideoURL               string                `json:"videoUrl"`
	SourceMeta             json.RawMessage       `json:"sourceMeta"`
	AIContext              json.RawMessage       `json:"aiContext"`
	VoiceExplanation       json.RawMessage       `json:"voiceExplanation"`
	Difficulty             string                `json:"difficulty"`
	ExamType               string                `json:"examType"`
	Source                 string                `json:"source"`
	SourceYear             *int                  `json:"year"`
	RevisionNote           string                `json:"revisionNote"`
	Options                []OptionInput         `json:"options"`
	SkillLinks             []SkillLinkInput      `json:"skillLinks"`
}

type CreateInput struct {
	QuestionCode       string             `json:"questionCode"`
	SectionID          string             `json:"sectionId,omitempty"`
	CollectionIDs      []string           `json:"collectionIds,omitempty"`
	OwnerType          question.OwnerType `json:"ownerType"`
	OwnerID            string             `json:"ownerId"`
	AssignedTeacherID  string             `json:"assignedTeacherId"`
	AssignedReviewerID string             `json:"assignedReviewerId"`
	Version            VersionInput       `json:"version"`
}

type AssignmentInput struct {
	AssignedTeacherID  string `json:"assignedTeacherId"`
	AssignedReviewerID string `json:"assignedReviewerId"`
}

type WorkflowInput struct {
	ExpectedCurrentVersion int                     `json:"expectedCurrentVersion"`
	Status                 question.WorkflowStatus `json:"status"`
	ReviewerNotes          string                  `json:"reviewerNotes"`
}

func (s *Service) Create(ctx context.Context, actor identity.User, input CreateInput) (question.Question, error) {
	isSchoolStaff := actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) && !isSchoolStaff {
		return question.Question{}, ErrForbidden
	}
	if len(input.CollectionIDs) > 0 && !actor.HasRole(identity.RoleAdmin) {
		return question.Question{}, ErrForbidden
	}
	collectionIDs, err := normalizeCollectionIDs(input.CollectionIDs)
	if err != nil {
		return question.Question{}, err
	}
	sectionID := strings.TrimSpace(input.SectionID)
	if sectionID != "" && !actor.HasRole(identity.RoleAdmin) {
		return question.Question{}, ErrForbidden
	}
	if sectionID != "" && !sectionUUID.MatchString(sectionID) {
		return question.Question{}, ErrInvalidInput
	}
	code := strings.TrimSpace(input.QuestionCode)
	if code == "" || len(code) > 120 {
		return question.Question{}, ErrInvalidInput
	}
	version, err := normalizeVersion(input.Version)
	if err != nil {
		return question.Question{}, err
	}
	if err := validateVersionAssetUUIDs(version); err != nil {
		return question.Question{}, err
	}

	ownerType := input.OwnerType
	ownerID := strings.TrimSpace(input.OwnerID)
	assignedTeacherID := strings.TrimSpace(input.AssignedTeacherID)
	assignedReviewerID := strings.TrimSpace(input.AssignedReviewerID)
	switch {
	case actor.HasRole(identity.RoleAdmin):
		if ownerType == "" {
			ownerType = question.OwnerPlatform
		}
		if ownerType != question.OwnerPlatform && ownerType != question.OwnerTeacher && ownerType != question.OwnerSchool {
			return question.Question{}, ErrInvalidInput
		}
		if ownerType == question.OwnerPlatform {
			ownerID = ""
		}
		if (ownerType == question.OwnerTeacher || ownerType == question.OwnerSchool) && !validUUID(ownerID) {
			return question.Question{}, ErrInvalidInput
		}
		if assignedTeacherID != "" && !validUUID(assignedTeacherID) {
			return question.Question{}, ErrInvalidInput
		}
		if assignedReviewerID != "" && !validUUID(assignedReviewerID) {
			return question.Question{}, ErrInvalidInput
		}
		if assignedTeacherID != "" && assignedReviewerID != "" && assignedTeacherID == assignedReviewerID {
			return question.Question{}, ErrInvalidInput
		}
		if ownerType == question.OwnerTeacher {
			if err := s.validateAssignedTeacherScope(ctx, ownerID, version.PathID, version.SubjectID); err != nil {
				return question.Question{}, err
			}
		}
		if err := s.validateAssignedTeacherScope(ctx, assignedTeacherID, version.PathID, version.SubjectID); err != nil {
			return question.Question{}, err
		}
		if err := s.validateAssignedReviewerScope(ctx, assignedReviewerID, version.PathID, version.SubjectID); err != nil {
			return question.Question{}, err
		}
	case isSchoolStaff && (ownerType == question.OwnerSchool || !actor.HasRole(identity.RoleTeacher)):
		if ownerType != question.OwnerSchool {
			return question.Question{}, ErrForbidden
		}
		if !validUUID(ownerID) {
			return question.Question{}, ErrInvalidInput
		}
		if err := s.requireSchoolScope(ctx, actor, ownerID); err != nil {
			return question.Question{}, err
		}
		assignedTeacherID = ""
		assignedReviewerID = ""
	case actor.HasRole(identity.RoleTeacher):
		if err := s.requireAuthorScope(ctx, actor, version.PathID, version.SubjectID); err != nil {
			return question.Question{}, err
		}
		ownerType = question.OwnerTeacher
		ownerID = actor.ID
		assignedTeacherID = actor.ID
		assignedReviewerID = ""
	default:
		return question.Question{}, ErrForbidden
	}

	return s.repo.Create(ctx, actor.ID, question.CreateCommand{
		QuestionCode:       code,
		PathID:             version.PathID,
		SubjectID:          version.SubjectID,
		SectionID:          sectionID,
		CollectionIDs:      collectionIDs,
		OwnerType:          ownerType,
		OwnerID:            ownerID,
		AssignedTeacherID:  assignedTeacherID,
		AssignedReviewerID: assignedReviewerID,
		Version:            version,
		SkillLinks:         append([]question.SkillLink(nil), version.SkillLinks...),
	})
}

func (s *Service) SetAssignment(ctx context.Context, actor identity.User, questionID string, input AssignmentInput) (question.Question, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return question.Question{}, ErrForbidden
	}
	questionID = strings.TrimSpace(questionID)
	assignedTeacherID := strings.TrimSpace(input.AssignedTeacherID)
	assignedReviewerID := strings.TrimSpace(input.AssignedReviewerID)
	if !validUUID(questionID) {
		return question.Question{}, ErrInvalidInput
	}
	if assignedTeacherID != "" && !validUUID(assignedTeacherID) {
		return question.Question{}, ErrInvalidInput
	}
	if assignedReviewerID != "" && !validUUID(assignedReviewerID) {
		return question.Question{}, ErrInvalidInput
	}
	if assignedTeacherID != "" && assignedReviewerID != "" && assignedTeacherID == assignedReviewerID {
		return question.Question{}, ErrInvalidInput
	}
	current, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.Question{}, err
	}
	if err := s.validateAssignedTeacherScope(ctx, assignedTeacherID, current.PathID, current.SubjectID); err != nil {
		return question.Question{}, err
	}
	if err := s.validateAssignedReviewerScope(ctx, assignedReviewerID, current.PathID, current.SubjectID); err != nil {
		return question.Question{}, err
	}
	repo, ok := s.repo.(AssignmentRepository)
	if !ok {
		return question.Question{}, ErrForbidden
	}
	return repo.SetAssignment(ctx, actor.ID, questionID, assignedTeacherID, assignedReviewerID)
}

func (s *Service) requireRowAccess(ctx context.Context, actor identity.User, row question.Question) (bool, error) {
	if actor.HasRole(identity.RoleAdmin) {
		return true, nil
	}
	if row.OwnerType == question.OwnerSchool && (actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)) {
		if err := s.requireSchoolScope(ctx, actor, row.OwnerID); err == nil {
			return true, nil
		} else if !errors.Is(err, ErrForbidden) {
			return false, err
		}
	}
	if actor.HasRole(identity.RoleTeacher) && canEdit(actor, row) {
		if err := s.requireAuthorScope(ctx, actor, row.PathID, row.SubjectID); err != nil {
			return false, err
		}
		return false, nil
	}
	if actor.HasRole(identity.RoleTeacher) && row.AssignedReviewerID == actor.ID {
		ok, err := s.canReview(ctx, actor.ID, row.PathID, row.SubjectID)
		if err != nil {
			return false, err
		}
		if !ok {
			return false, ErrForbidden
		}
		return false, nil
	}
	return false, ErrForbidden
}

func (s *Service) AppendVersion(ctx context.Context, actor identity.User, questionID string, expected int, input VersionInput) (question.Question, error) {
	questionID = strings.TrimSpace(questionID)
	if !validUUID(questionID) || expected < 1 {
		return question.Question{}, ErrInvalidInput
	}
	current, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.Question{}, err
	}
	isManager, err := s.requireRowAccess(ctx, actor, current)
	if err != nil {
		return question.Question{}, err
	}
	if !isManager && !canEdit(actor, current) {
		return question.Question{}, ErrForbidden
	}
	if current.WorkflowStatus == question.WorkflowApproved || current.WorkflowStatus == question.WorkflowArchived {
		return question.Question{}, ErrWorkflow
	}
	version, err := normalizeVersion(input)
	if err != nil {
		return question.Question{}, err
	}
	if err := validateVersionAssetUUIDs(version); err != nil {
		return question.Question{}, err
	}
	if !isManager {
		if err := s.requireAuthorScope(ctx, actor, version.PathID, version.SubjectID); err != nil {
			return question.Question{}, err
		}
	}
	row, err := s.repo.AppendVersion(ctx, actor.ID, questionID, expected, version)
	if errors.Is(err, question.ErrVersionConflict) {
		return question.Question{}, ErrVersionConflict
	}
	return row, err
}

// WorkflowResult is the outcome of a workflow transition. AuthorNotified
// is true only when a rejection notification actually reached the author,
// so callers never claim a notification that did not happen.
type WorkflowResult struct {
	Question       question.Question
	AuthorNotified bool
}

func (s *Service) SetWorkflow(ctx context.Context, actor identity.User, questionID string, input WorkflowInput) (question.Question, error) {
	result, err := s.SetWorkflowResult(ctx, actor, questionID, input)
	return result.Question, err
}

func (s *Service) SetWorkflowResult(ctx context.Context, actor identity.User, questionID string, input WorkflowInput) (WorkflowResult, error) {
	questionID = strings.TrimSpace(questionID)
	input.ReviewerNotes = strings.TrimSpace(input.ReviewerNotes)
	if !validUUID(questionID) || input.ExpectedCurrentVersion < 1 || !question.ValidWorkflowStatus(input.Status) || utf8.RuneCountInString(input.ReviewerNotes) > 4000 {
		return WorkflowResult{}, ErrInvalidInput
	}
	// No reviewer role may reject silently: the author must be told what
	// to fix, whether the reviewer is a platform admin, a school manager
	// or the assigned reviewer.
	if input.Status == question.WorkflowRejected && input.ReviewerNotes == "" {
		return WorkflowResult{}, ErrReviewNotesRequired
	}
	current, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return WorkflowResult{}, err
	}
	if current.WorkflowStatus == question.WorkflowArchived {
		return WorkflowResult{}, ErrWorkflow
	}
	isManager, err := s.requireRowAccess(ctx, actor, current)
	if err != nil {
		return WorkflowResult{}, err
	}
	var row question.Question
	switch {
	case isManager:
		if !validAdminTransition(current.WorkflowStatus, input.Status) {
			return WorkflowResult{}, ErrWorkflow
		}
		if input.Status == question.WorkflowApproved || input.Status == question.WorkflowPendingReview {
			if err := validatePublishable(current); err != nil {
				return WorkflowResult{}, err
			}
		}
		row, err = s.repo.SetWorkflow(ctx, actor.ID, questionID, input.ExpectedCurrentVersion, input.Status, input.ReviewerNotes)
	case current.AssignedReviewerID == actor.ID && !canEdit(actor, current):
		if current.WorkflowStatus != question.WorkflowPendingReview || (input.Status != question.WorkflowApproved && input.Status != question.WorkflowRejected) {
			return WorkflowResult{}, ErrWorkflow
		}
		if input.Status == question.WorkflowApproved {
			if err := validatePublishable(current); err != nil {
				return WorkflowResult{}, err
			}
		}
		row, err = s.repo.SetWorkflow(ctx, actor.ID, questionID, input.ExpectedCurrentVersion, input.Status, input.ReviewerNotes)
	default:
		allowed := (current.WorkflowStatus == question.WorkflowDraft || current.WorkflowStatus == question.WorkflowRejected) && input.Status == question.WorkflowPendingReview
		allowed = allowed || (current.WorkflowStatus == question.WorkflowPendingReview && input.Status == question.WorkflowDraft)
		if !allowed {
			return WorkflowResult{}, ErrWorkflow
		}
		if input.Status == question.WorkflowPendingReview {
			if err := validatePublishable(current); err != nil {
				return WorkflowResult{}, err
			}
		}
		row, err = s.repo.SetWorkflow(ctx, actor.ID, questionID, input.ExpectedCurrentVersion, input.Status, input.ReviewerNotes)
	}
	if errors.Is(err, question.ErrVersionConflict) {
		return WorkflowResult{}, ErrVersionConflict
	}
	if err != nil {
		return WorkflowResult{}, err
	}
	result := WorkflowResult{Question: row}
	if input.Status != question.WorkflowRejected {
		return result, nil
	}
	return s.notifyRejectionAuthor(ctx, row, input.ReviewerNotes)
}

// notifyRejectionAuthor sends the single in-app rejection notification to
// the author only. A workflow transition does not bump the question
// version, so the idempotency key binds the question and the updatedAt
// the rejection produced; resending the same rejection reuses the first
// notification instead of duplicating it.
func (s *Service) notifyRejectionAuthor(ctx context.Context, row question.Question, notes string) (WorkflowResult, error) {
	result := WorkflowResult{Question: row}
	if s.notifier == nil {
		return result, nil
	}
	authorID := questionAuthorID(row)
	if authorID == "" {
		return result, nil
	}
	notified, err := s.notifier.NotifyAuthor(
		ctx, authorID,
		fmt.Sprintf("question:%s:%s", row.ID, row.UpdatedAt.UTC().Format(time.RFC3339Nano)),
		"رُفض سؤالك في المراجعة",
		rejectionNotificationBody(row, notes),
	)
	if err != nil {
		return result, fmt.Errorf("%w: %v", ErrAuthorNotification, err)
	}
	result.AuthorNotified = notified
	return result, nil
}

// questionAuthorID resolves the single author a rejection notification
// belongs to: whoever created the question, falling back to the assigned
// teacher, then the owning teacher. Nobody else receives the notes.
func questionAuthorID(row question.Question) string {
	candidates := []string{row.CreatedBy, row.AssignedTeacherID}
	if row.OwnerType == question.OwnerTeacher {
		candidates = append(candidates, row.OwnerID)
	}
	for _, id := range candidates {
		if strings.TrimSpace(id) != "" {
			return strings.TrimSpace(id)
		}
	}
	return ""
}

// rejectionNotificationBody fits the stored notification body limit (4000
// characters); the full notes always remain readable in the editor.
func rejectionNotificationBody(row question.Question, notes string) string {
	label := strings.TrimSpace(row.QuestionCode)
	if label == "" {
		label = strings.TrimSpace(row.Version.TextContent)
	}
	body := fmt.Sprintf("رُفض سؤال «%s» في المراجعة.\nملاحظات المراجع: %s\nعدّل السؤال بناءً على الملاحظات ثم أعد إرساله للمراجعة.", label, notes)
	if runes := []rune(body); len(runes) > 4000 {
		body = string(runes[:3999]) + "…"
	}
	return body
}

func (s *Service) StaffGet(ctx context.Context, actor identity.User, questionID string) (question.Question, error) {
	questionID = strings.TrimSpace(questionID)
	if !validUUID(questionID) {
		return question.Question{}, ErrInvalidInput
	}
	row, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.Question{}, err
	}
	if _, err := s.requireRowAccess(ctx, actor, row); err != nil {
		return question.Question{}, err
	}
	return row, nil
}

func (s *Service) LearnerGet(ctx context.Context, actor identity.User, questionID string) (question.Question, error) {
	if strings.TrimSpace(actor.ID) == "" {
		return question.Question{}, ErrForbidden
	}
	questionID = strings.TrimSpace(questionID)
	if !validUUID(questionID) {
		return question.Question{}, ErrInvalidInput
	}
	row, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.Question{}, err
	}
	if row.WorkflowStatus != question.WorkflowApproved {
		return question.Question{}, question.ErrNotFound
	}
	// D6: this endpoint carries no learning context or entitlement proof, so
	// knowing an approved question ID (for example from public search) must
	// not unlock the full question. Learners reach questions through their
	// assessment/training flows, which embed them server-side. Approved
	// preview here stays with staff, and school/teacher-owned questions stay
	// with their owners.
	if actor.HasRole(identity.RoleAdmin) {
		return row, nil
	}
	switch row.OwnerType {
	case question.OwnerTeacher:
		if actor.HasRole(identity.RoleTeacher) && row.OwnerID == actor.ID {
			return row, nil
		}
		return question.Question{}, ErrForbidden
	case question.OwnerSchool:
		if actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor) {
			if err := s.requireSchoolScope(ctx, actor, row.OwnerID); err != nil {
				return question.Question{}, err
			}
			return row, nil
		}
		return question.Question{}, ErrForbidden
	default: // platform-owned approved preview for staff consumers
		if actor.HasRole(identity.RoleTeacher) ||
			actor.HasRole(identity.RoleSupervisor) ||
			actor.HasRole(identity.RoleSchoolAdmin) {
			return row, nil
		}
		return question.Question{}, ErrForbidden
	}
}

func (s *Service) prepareTeacherListScope(
	ctx context.Context,
	actor identity.User,
	query *question.ListQuery,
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

func (s *Service) StaffList(ctx context.Context, actor identity.User, query question.ListQuery) (question.QuestionPage, error) {
	if query.CollectionID != "" && !actor.HasRole(identity.RoleAdmin) {
		return question.QuestionPage{}, ErrForbidden
	}
	isSchoolStaff := actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) && !isSchoolStaff {
		return question.QuestionPage{}, ErrForbidden
	}
	if query.TeacherPicker && actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) && query.Limit > 50 {
		query.Limit = 50
	}
	if err := normalizeListQuery(&query); err != nil {
		return question.QuestionPage{}, err
	}
	if query.TeacherPicker && actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		// Assessment picker: exact path+subject is mandatory, approval is
		// forced server-side, and the page stays bounded for bandwidth.
		if query.PathID == "" || query.SubjectID == "" || query.OwnerSchoolID != "" {
			return question.QuestionPage{}, ErrForbidden
		}
		if err := s.requireAuthorScope(ctx, actor, query.PathID, query.SubjectID); err != nil {
			return question.QuestionPage{}, err
		}
		query.WorkflowStatus = question.WorkflowApproved
		query.TeacherPickerUserID = actor.ID
		query.TeacherScopeUserID = ""
		if query.Limit > 50 {
			query.Limit = 50
		}
		return s.repo.List(ctx, query)
	}
	switch {
	case actor.HasRole(identity.RoleAdmin):
		// full access with optional filters including OwnerSchoolID
	case query.OwnerSchoolID != "" && isSchoolStaff:
		if err := s.requireSchoolScope(ctx, actor, query.OwnerSchoolID); err != nil {
			return question.QuestionPage{}, err
		}
	case actor.HasRole(identity.RoleTeacher):
		query.TeacherScopeUserID = actor.ID
		if err := s.prepareTeacherListScope(ctx, actor, &query); err != nil {
			return question.QuestionPage{}, err
		}
	default:
		return question.QuestionPage{}, ErrForbidden
	}
	return s.repo.List(ctx, query)
}

func (s *Service) Coverage(ctx context.Context, actor identity.User, query question.CoverageQuery) (question.Coverage, error) {
	if query.CollectionID != "" && !actor.HasRole(identity.RoleAdmin) {
		return question.Coverage{}, ErrForbidden
	}
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return question.Coverage{}, ErrForbidden
	}
	if err := normalizeListQuery(&query.ListQuery); err != nil {
		return question.Coverage{}, err
	}
	if query.SkillPage == 0 {
		query.SkillPage = 1
	}
	if query.SkillLimit == 0 {
		query.SkillLimit = 100
	}
	if query.SkillPage < 1 || query.SkillLimit < 1 || query.SkillLimit > 100 {
		return question.Coverage{}, ErrInvalidInput
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		query.TeacherScopeUserID = actor.ID
	}
	if err := s.prepareTeacherListScope(ctx, actor, &query.ListQuery); err != nil {
		return question.Coverage{}, err
	}
	return s.repo.Coverage(ctx, query)
}

func normalizeListQuery(query *question.ListQuery) error {
	if query.Page == 0 {
		query.Page = 1
	}
	if query.Limit == 0 {
		query.Limit = 80
	}
	query.Search = strings.TrimSpace(query.Search)
	query.PathID = strings.TrimSpace(query.PathID)
	query.SubjectID = strings.TrimSpace(query.SubjectID)
	query.MainSkillID = strings.TrimSpace(query.MainSkillID)
	query.Difficulty = strings.TrimSpace(query.Difficulty)
	query.ExamType = strings.TrimSpace(query.ExamType)
	query.Source = strings.TrimSpace(query.Source)
	query.OwnerSchoolID = strings.TrimSpace(query.OwnerSchoolID)

	if query.Page < 1 || query.Limit < 1 || query.Limit > 100 || len(query.Search) > 200 ||
		len(query.Difficulty) > 64 || len(query.ExamType) > 64 || len(query.Source) > 64 ||
		len(query.SkillIDs) > 20 {
		return ErrInvalidInput
	}
	for _, value := range []string{query.PathID, query.SubjectID, query.MainSkillID, query.OwnerSchoolID, query.CollectionID} {
		if value != "" && !validUUID(value) {
			return ErrInvalidInput
		}
	}
	for i := range query.SkillIDs {
		query.SkillIDs[i] = strings.TrimSpace(query.SkillIDs[i])
		if !validUUID(query.SkillIDs[i]) {
			return ErrInvalidInput
		}
	}
	if query.QuestionType != "" && !question.ValidQuestionType(query.QuestionType) {
		return ErrInvalidInput
	}
	if query.WorkflowStatus != "" && !question.ValidWorkflowStatus(query.WorkflowStatus) {
		return ErrInvalidInput
	}
	if query.Year != nil && (*query.Year < 1900 || *query.Year > 2200) {
		return ErrInvalidInput
	}
	return nil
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

func canEdit(actor identity.User, row question.Question) bool {
	if actor.HasRole(identity.RoleAdmin) {
		return true
	}
	if !actor.HasRole(identity.RoleTeacher) {
		return false
	}
	return row.OwnerType == question.OwnerTeacher && row.OwnerID == actor.ID || row.AssignedTeacherID == actor.ID
}

func normalizeVersion(input VersionInput) (question.VersionCommand, error) {
	input.PathID = strings.TrimSpace(input.PathID)
	input.SubjectID = strings.TrimSpace(input.SubjectID)
	input.TextContent = strings.TrimSpace(input.TextContent)
	input.ImageAssetID = strings.TrimSpace(input.ImageAssetID)
	input.ImageAlt = strings.TrimSpace(input.ImageAlt)
	input.Explanation = strings.TrimSpace(input.Explanation)
	input.Hint = strings.TrimSpace(input.Hint)
	input.SolvingStrategy = strings.TrimSpace(input.SolvingStrategy)
	input.VideoURL = strings.TrimSpace(input.VideoURL)
	input.Difficulty = strings.TrimSpace(input.Difficulty)
	input.ExamType = strings.TrimSpace(input.ExamType)
	input.Source = strings.TrimSpace(input.Source)
	input.RevisionNote = strings.TrimSpace(input.RevisionNote)

	if !validUUID(input.PathID) || !validUUID(input.SubjectID) || !question.ValidQuestionType(input.QuestionType) || (input.TextContent == "" && input.ImageAssetID == "") {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if len(input.TextContent) > 20000 || len(input.Explanation) > 30000 || len(input.Hint) > 10000 || len(input.SolvingStrategy) > 20000 || len(input.ImageAlt) > 1000 || len(input.RevisionNote) > 1000 {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if input.SourceYear != nil && (*input.SourceYear < 1900 || *input.SourceYear > 2200) {
		return question.VersionCommand{}, ErrInvalidInput
	}

	presentation, err := question.ParseLearnerPresentation(input.SourceMeta)
	if err != nil {
		return question.VersionCommand{}, ErrInvalidInput
	}
	labelOnly := presentation != nil && presentation.ShowOptionLabels != nil && *presentation.ShowOptionLabels && presentation.ShowOptionText != nil && !*presentation.ShowOptionText
	options := make([]question.Option, 0, len(input.Options))
	for i, item := range input.Options {
		text := strings.TrimSpace(item.Text)
		assetID := strings.TrimSpace(item.AssetID)
		if text == "" && assetID == "" && !input.OptionsEmbeddedInImage && !labelOnly {
			return question.VersionCommand{}, ErrInvalidInput
		}
		options = append(options, question.Option{Index: i, Text: text, AssetID: assetID})
	}
	if len(options) > 12 {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if input.QuestionType == question.QuestionEssay && input.CorrectOptionIndex != nil {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if input.CorrectOptionIndex != nil && (*input.CorrectOptionIndex < 0 || *input.CorrectOptionIndex >= len(options)) && !input.OptionsEmbeddedInImage {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if (input.QuestionType == question.QuestionMCQ || input.QuestionType == question.QuestionTrueFalse) && !input.OptionsEmbeddedInImage && len(options) < 2 {
		return question.VersionCommand{}, ErrInvalidInput
	}
	if input.OptionsEmbeddedInImage {
		// Older import clients supply only AI context for the text already in
		// the image. Materialize choice positions without exposing that text;
		// answer validation and attempts both require question_options rows.
		if len(options) == 0 {
			count := embeddedOptionTextCount(input.AIContext)
			if count < 2 || count > 12 {
				return question.VersionCommand{}, ErrInvalidInput
			}
			for i := 0; i < count; i++ {
				options = append(options, question.Option{Index: i})
			}
		}
		if input.ImageAssetID == "" || (len(options) < 2 && !hasEmbeddedOptionTexts(input.AIContext)) {
			return question.VersionCommand{}, ErrInvalidInput
		}
		if len(options) > 0 && (len(options) < 2 || (input.CorrectOptionIndex != nil && (*input.CorrectOptionIndex < 0 || *input.CorrectOptionIndex >= len(options)))) {
			return question.VersionCommand{}, ErrInvalidInput
		}
	}

	links := make([]question.SkillLink, 0, len(input.SkillLinks))
	seen := make(map[string]struct{}, len(input.SkillLinks))
	mainCount := 0
	for _, link := range input.SkillLinks {
		id := strings.TrimSpace(link.SkillID)
		if !validUUID(id) || (link.RelationType != question.RelationMain && link.RelationType != question.RelationSub && link.RelationType != question.RelationSecondary) {
			return question.VersionCommand{}, ErrInvalidInput
		}
		if _, exists := seen[id]; exists {
			return question.VersionCommand{}, ErrInvalidInput
		}
		seen[id] = struct{}{}
		if link.RelationType == question.RelationMain {
			mainCount++
		}
		links = append(links, question.SkillLink{SkillID: id, RelationType: link.RelationType})
	}
	if mainCount != 1 {
		return question.VersionCommand{}, ErrInvalidInput
	}

	for _, raw := range []json.RawMessage{input.SourceMeta, input.AIContext, input.VoiceExplanation} {
		if len(raw) > 0 && !json.Valid(raw) {
			return question.VersionCommand{}, ErrInvalidInput
		}
	}
	if presentation != nil && presentation.ShowOptionLabels != nil && !*presentation.ShowOptionLabels {
		showText := !input.OptionsEmbeddedInImage
		if presentation.ShowOptionText != nil {
			showText = *presentation.ShowOptionText
		}
		if len(options) == 0 {
			return question.VersionCommand{}, ErrInvalidInput
		}
		for _, option := range options {
			if !(showText && option.Text != "") && (input.OptionsEmbeddedInImage || option.AssetID == "") {
				return question.VersionCommand{}, ErrInvalidInput
			}
		}
	}

	return question.VersionCommand{
		PathID: input.PathID, SubjectID: input.SubjectID, QuestionType: input.QuestionType,
		TextContent: input.TextContent, ImageAssetID: input.ImageAssetID, ImageAlt: input.ImageAlt,
		OptionsEmbeddedInImage: input.OptionsEmbeddedInImage, CorrectOptionIndex: input.CorrectOptionIndex,
		Explanation: input.Explanation, Hint: input.Hint, SolvingStrategy: input.SolvingStrategy, VideoURL: input.VideoURL,
		SourceMeta: normalizeJSON(input.SourceMeta), AIContext: normalizeJSON(input.AIContext), VoiceExplanation: normalizeJSON(input.VoiceExplanation),
		Difficulty: input.Difficulty, ExamType: input.ExamType, Source: input.Source, SourceYear: input.SourceYear,
		RevisionNote: input.RevisionNote, Options: options, SkillLinks: links,
	}, nil
}

func validAdminTransition(from, to question.WorkflowStatus) bool {
	switch from {
	case question.WorkflowDraft, question.WorkflowRejected:
		return to == question.WorkflowPendingReview || to == question.WorkflowArchived
	case question.WorkflowPendingReview:
		return to == question.WorkflowApproved || to == question.WorkflowRejected || to == question.WorkflowDraft || to == question.WorkflowArchived
	case question.WorkflowApproved:
		return to == question.WorkflowRejected || to == question.WorkflowArchived
	default:
		return false
	}
}

func validatePublishable(row question.Question) error {
	v := row.Version
	if v.QuestionType != question.QuestionEssay && v.CorrectOptionIndex == nil {
		return ErrInvalidInput
	}
	if v.ImageAssetID != "" && strings.TrimSpace(v.Explanation) == "" {
		return ErrInvalidInput
	}
	if v.OptionsEmbeddedInImage {
		count := len(row.Options)
		if count == 0 {
			count = embeddedOptionTextCount(v.AIContext)
		}
		if count < 2 || v.CorrectOptionIndex == nil || *v.CorrectOptionIndex < 0 || *v.CorrectOptionIndex >= count {
			return ErrInvalidInput
		}
	}
	return nil
}

func hasEmbeddedOptionTexts(raw json.RawMessage) bool { return embeddedOptionTextCount(raw) >= 2 }

func embeddedOptionTextCount(raw json.RawMessage) int {
	if len(raw) == 0 {
		return 0
	}
	var value struct {
		OptionTexts []string `json:"optionTexts"`
	}
	if json.Unmarshal(raw, &value) != nil {
		return 0
	}
	for _, item := range value.OptionTexts {
		if strings.TrimSpace(item) == "" {
			return 0
		}
	}
	return len(value.OptionTexts)
}

func validateVersionAssetUUIDs(version question.VersionCommand) error {
	if version.ImageAssetID != "" && !validUUID(version.ImageAssetID) {
		return ErrInvalidInput
	}
	for _, option := range version.Options {
		if option.AssetID != "" && !validUUID(option.AssetID) {
			return ErrInvalidInput
		}
	}
	return nil
}

func normalizeJSON(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return json.RawMessage(`{}`)
	}
	return raw
}
