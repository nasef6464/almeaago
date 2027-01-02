package application

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

var (
	ErrInvalidInput               = errors.New("invalid learning request")
	ErrForbidden                  = errors.New("learning operation forbidden")
	ErrNotFound                   = learning.ErrNotFound
	ErrConflict                   = learning.ErrConflict
	ErrNotDue                     = learning.ErrNotDue
	ErrIncompleteReadiness        = errors.New("incomplete mastery readiness evidence")
	ErrIncompleteReviewProjection = errors.New("incomplete pinned review question projection")
)

type Repository interface {
	ApplyAssessmentEvidence(context.Context, learning.SubmissionEvidence) (learning.ApplyResult, error)
	ListSkillProgress(context.Context, string, string, string, int, int) (learning.SkillProgressPage, error)
	ReadinessSnapshot(context.Context, string, string, string, int, time.Time) (learning.SkillProgressPage, int, error)
	WeakestSkillProgress(context.Context, string, string, string) (*learning.SkillProgress, error)
	ListReviewCards(context.Context, string, learning.ReviewTab, string, string, int, int) ([]learning.ReviewCard, bool, error)
	SetSavedReview(context.Context, string, string, bool) error
	ListDueReviewCards(context.Context, string, learning.ReviewTab, string, string, int, int, time.Time) ([]learning.ReviewCard, bool, error)
	GetReviewCard(context.Context, string, string) (learning.ReviewCard, error)
	GetReviewSubmissionByKey(context.Context, string, string) (*learning.ReviewSubmission, error)
	ApplyReviewAnswer(context.Context, learning.ReviewAnswerEvent) (learning.ReviewSubmission, error)
	GetSpeedDrillAttempt(context.Context, string, string) (*learning.SpeedDrillGradeResult, error)
	RecordSpeedDrillAttempt(context.Context, string, learning.SpeedDrillGradeResult) (learning.SpeedDrillGradeResult, bool, error)
}

type ReviewQuestionReader interface {
	ReviewBatch(context.Context, []question.ReviewRef) ([]question.ReviewProjection, error)
}

type SkillRewardSink interface {
	OnSkillMastered(ctx context.Context, studentID, skillID, prevStatus, newStatus, attemptID string) error
}

type Service struct {
	repo                Repository
	questions           ReviewQuestionReader
	rewards             SkillRewardSink
	syntheticCTTPreview bool
}

func NewService(repo Repository, questions ReviewQuestionReader) *Service {
	return &Service{repo: repo, questions: questions}
}

func (s *Service) WithRewards(sink SkillRewardSink) *Service {
	s.rewards = sink
	return s
}

func requireStudent(actor identity.User) error {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleStudent) {
		return ErrForbidden
	}
	return nil
}

func (s *Service) ApplyAssessmentSubmission(ctx context.Context, event learning.SubmissionEvidence) error {
	if strings.TrimSpace(event.StudentID) == "" || strings.TrimSpace(event.AttemptID) == "" ||
		event.OccurredAt.IsZero() || len(event.Questions) == 0 || len(event.Questions) > 500 {
		return ErrInvalidInput
	}
	self := event.SourceKind == "self"
	if self {
		switch event.EvidenceType {
		case "assessment", "remediation", "recheck", "mastery_review":
		default:
			return ErrInvalidInput
		}
		if event.AssessmentID != "" || event.AssessmentVersion != 0 {
			return ErrInvalidInput
		}
	} else if event.SourceKind != "" || (event.EvidenceType != "" && event.EvidenceType != "assessment") || strings.TrimSpace(event.AssessmentID) == "" || event.AssessmentVersion < 1 || strings.TrimSpace(event.PathID) == "" {
		return ErrInvalidInput
	}
	for _, item := range event.Questions {
		if strings.TrimSpace(item.QuestionID) == "" || item.QuestionVersion < 1 || len(item.SkillIDs) > 20 {
			return ErrInvalidInput
		}
		pathID, subjectID := item.PathID, item.SubjectID
		if pathID == "" && subjectID == "" {
			pathID, subjectID = event.PathID, event.SubjectID
		}
		if strings.TrimSpace(pathID) == "" || strings.TrimSpace(subjectID) == "" || (event.PathID != "" && pathID != event.PathID) ||
			(event.SubjectID != "" && subjectID != event.SubjectID) {
			return ErrInvalidInput
		}
	}
	res, err := s.repo.ApplyAssessmentEvidence(ctx, event)
	if err != nil {
		return err
	}
	if s.rewards != nil {
		for _, tr := range res.MasteredTransitions {
			_ = s.rewards.OnSkillMastered(ctx, event.StudentID, tr.SkillID, tr.PreviousStatus, tr.NewStatus, event.AttemptID)
		}
	}
	return nil
}

func (s *Service) Progress(ctx context.Context, actor identity.User, pathID, subjectID string, page, limit int) (learning.SkillProgressPage, error) {
	if requireStudent(actor) != nil {
		return learning.SkillProgressPage{}, ErrForbidden
	}
	pathID = strings.TrimSpace(pathID)
	subjectID = strings.TrimSpace(subjectID)
	if pathID == "" {
		return learning.SkillProgressPage{}, ErrInvalidInput
	}
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return learning.SkillProgressPage{}, ErrInvalidInput
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	return s.repo.ListSkillProgress(ctx, actor.ID, pathID, subjectID, page, limit)
}

func (s *Service) Readiness(ctx context.Context, actor identity.User, pathID, subjectID string) (learning.MasteryReadiness, error) {
	if requireStudent(actor) != nil {
		return learning.MasteryReadiness{}, ErrForbidden
	}
	pathID = strings.TrimSpace(pathID)
	subjectID = strings.TrimSpace(subjectID)
	if pathID == "" {
		return learning.MasteryReadiness{}, ErrInvalidInput
	}
	// One SQL statement uses one PostgreSQL MVCC snapshot. Separate OFFSET
	// reads can silently skip rows when evidence changes between requests.
	const maxSkills = 10000
	if err := ctx.Err(); err != nil {
		return learning.MasteryReadiness{}, err
	}
	evaluatedAt := time.Now().UTC()
	page, totalSkillsInScope, err := s.repo.ReadinessSnapshot(ctx, actor.ID, pathID, subjectID, maxSkills, evaluatedAt)
	if err != nil {
		return learning.MasteryReadiness{}, err
	}
	if page.HasMore || len(page.Items) > maxSkills {
		return learning.MasteryReadiness{}, ErrIncompleteReadiness
	}
	seenSkills := make(map[string]struct{}, len(page.Items))
	for _, row := range page.Items {
		if row.PathID != "" && row.PathID != pathID {
			return learning.MasteryReadiness{}, ErrIncompleteReadiness
		}
		if subjectID != "" && row.SubjectID != "" && row.SubjectID != subjectID {
			return learning.MasteryReadiness{}, ErrIncompleteReadiness
		}
		if row.SkillID != "" {
			key := row.SubjectID + "\x00" + row.SkillID
			if _, duplicate := seenSkills[key]; duplicate {
				return learning.MasteryReadiness{}, ErrIncompleteReadiness
			}
			seenSkills[key] = struct{}{}
		}
	}
	result := learning.MasteryReadinessInScope(page.Items, totalSkillsInScope, evaluatedAt)
	if err := ctx.Err(); err != nil {
		return learning.MasteryReadiness{}, err
	}
	return result, nil
}

func (s *Service) NextAction(ctx context.Context, actor identity.User, pathID, subjectID string) (*learning.SkillProgress, error) {
	if requireStudent(actor) != nil {
		return nil, ErrForbidden
	}
	pathID = strings.TrimSpace(pathID)
	subjectID = strings.TrimSpace(subjectID)
	if pathID == "" {
		return nil, ErrInvalidInput
	}
	return s.repo.WeakestSkillProgress(ctx, actor.ID, pathID, subjectID)
}

func (s *Service) ReviewLibrary(ctx context.Context, actor identity.User, tab learning.ReviewTab, pathID, subjectID string, page, limit int) (learning.ReviewPage, error) {
	if requireStudent(actor) != nil {
		return learning.ReviewPage{}, ErrForbidden
	}
	if !learning.ValidReviewTab(tab) {
		tab = learning.ReviewAll
	}
	pathID = strings.TrimSpace(pathID)
	subjectID = strings.TrimSpace(subjectID)
	if pathID == "" {
		return learning.ReviewPage{}, ErrInvalidInput
	}
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return learning.ReviewPage{}, ErrInvalidInput
	}
	if limit < 1 {
		limit = 20
	}
	if limit > 50 {
		limit = 50
	}
	cards, more, err := s.repo.ListReviewCards(ctx, actor.ID, tab, pathID, subjectID, page, limit)
	if err != nil {
		return learning.ReviewPage{}, err
	}
	if len(cards) == 0 {
		return learning.ReviewPage{Items: []learning.ReviewItem{}, Page: page, Limit: limit, HasMore: more}, nil
	}
	if s.questions == nil {
		return learning.ReviewPage{}, errors.New("review question reader is not configured")
	}
	refs := make([]question.ReviewRef, 0, len(cards))
	for _, card := range cards {
		refs = append(refs, question.ReviewRef{QuestionID: card.QuestionID, Version: card.QuestionVersion})
	}
	projections, err := s.questions.ReviewBatch(ctx, refs)
	if err != nil {
		return learning.ReviewPage{}, err
	}
	byKey := make(map[string]question.ReviewProjection, len(projections))
	for _, projection := range projections {
		byKey[projection.ID+":"+strconv.Itoa(projection.Version)] = projection
	}
	now := time.Now().UTC()
	items := make([]learning.ReviewItem, 0, len(cards))
	for _, card := range cards {
		projection, ok := byKey[card.QuestionID+":"+strconv.Itoa(card.QuestionVersion)]
		if !ok {
			// A persisted card must not disappear from a successful review page.
			// The client already distinguishes failed reads from genuinely empty ones.
			return learning.ReviewPage{}, ErrIncompleteReviewProjection
		}
		dueForRetry := !card.NextReviewAt.IsZero() && !card.NextReviewAt.After(now)
		reviewQuestion := learning.ReviewQuestion{
			ID: projection.ID, Version: projection.Version, Type: string(projection.QuestionType),
			Text: projection.TextContent, Passage: projection.Passage,
			LearnerPresentation: projection.LearnerPresentation,
			ImageAssetID:        projection.ImageAssetID, ImageAlt: projection.ImageAlt,
			OptionsEmbeddedInImage: projection.OptionsEmbeddedInImage,
			Difficulty:             projection.Difficulty,
		}
		if !dueForRetry {
			// Withhold answer key, explanation, hints, and solution video while the card is due for retry.
			reviewQuestion.CorrectOptionIndex = projection.CorrectOptionIndex
			reviewQuestion.Explanation = projection.Explanation
			reviewQuestion.Hint = projection.Hint
			reviewQuestion.SolvingStrategy = projection.SolvingStrategy
		}
		for _, option := range projection.Options {
			reviewQuestion.Options = append(reviewQuestion.Options, learning.ReviewQuestionOption{
				Index: option.Index, Text: option.Text, AssetID: option.AssetID,
			})
		}
		items = append(items, learning.ReviewItem{Card: card, Question: reviewQuestion})
	}
	return learning.ReviewPage{Items: items, Page: page, Limit: limit, HasMore: more}, nil
}

func (s *Service) SetSaved(ctx context.Context, actor identity.User, questionID string, saved bool) error {
	if requireStudent(actor) != nil {
		return ErrForbidden
	}
	questionID = strings.TrimSpace(questionID)
	if questionID == "" {
		return ErrInvalidInput
	}
	return s.repo.SetSavedReview(ctx, actor.ID, questionID, saved)
}
