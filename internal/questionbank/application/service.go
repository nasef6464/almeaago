package application

import (
	"context"
	"errors"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

var (
	ErrInvalidInput           = errors.New("invalid question input")
	ErrForbidden              = errors.New("question operation forbidden")
	ErrVersionConflict        = errors.New("question version conflict")
	ErrWorkflow               = errors.New("invalid question workflow transition")
	ErrMathReviewRequired     = errors.New("question math requires review")
	ErrMathCheckUnavailable   = errors.New("question math validator unavailable")
	ErrSeparateFigureRequired = errors.New("new figure revisions must use separate visible content")
	// ErrReviewNotesRequired blocks rejecting a question without telling
	// its author what to fix, for every reviewer role.
	ErrReviewNotesRequired = errors.New("reviewer notes are required to reject a question")
	// ErrAuthorNotification means the rejection was saved but the in-app
	// notification to the author could not be delivered.
	ErrAuthorNotification = errors.New("question author notification failed")
)

type Repository interface {
	Create(ctx context.Context, actorUserID string, command question.CreateCommand) (question.Question, error)
	AppendVersion(ctx context.Context, actorUserID, questionID string, expectedCurrentVersion int, allowApprovedRevision bool, command question.VersionCommand) (question.Question, error)
	SetWorkflow(ctx context.Context, actorUserID, questionID string, expectedCurrentVersion int, expectedStatus, status question.WorkflowStatus, reviewerNotes string) (question.Question, error)
	Get(ctx context.Context, questionID string) (question.Question, error)
	GetPublished(ctx context.Context, questionID string) (question.Question, error)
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

// ApprovalMathValidator is the trusted rendering verification port. It only
// receives server-read revisions after authorization, never a client verdict.
type ApprovalMathValidator interface {
	ValidateApprovalMath(context.Context, question.Question) error
}

type Service struct {
	repo          Repository
	scope         AuthorScope
	reviewerScope ReviewerScope
	notifier      AuthorNotifier
	mathValidator ApprovalMathValidator
}

func NewService(repo Repository) *Service { return &Service{repo: repo} }

// WithApprovalMathValidator injects the admission gate from the API composition.
// It remains present while the optional evaluator is dormant; direct unit
// constructions without it do not certify the server TeX gate.
func (s *Service) WithApprovalMathValidator(validator ApprovalMathValidator) *Service {
	s.mathValidator = validator
	return s
}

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
