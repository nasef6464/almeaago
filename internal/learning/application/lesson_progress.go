package application

import (
	"context"
	"errors"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

type LessonProgressRepository interface {
	GetLessonProgress(context.Context, string, string, learning.LessonProgressContext, string, string) (learning.LessonProgress, error)
	SaveVideoProgress(context.Context, string, string, learning.LessonProgressContext, string, string, int) (learning.LessonProgress, error)
	CompleteLesson(context.Context, string, string, learning.LessonProgressContext, string, string) (learning.LessonProgress, error)
}

// CourseCompletionReader returns only the authenticated learner's completed
// placements; callers intersect them with the current course curriculum.
type CourseCompletionReader interface {
	CompletedCourseLessons(context.Context, string, string) ([]string, error)
}

func (s *LessonProgressService) CourseCompletedLessons(ctx context.Context, actor identity.User, courseID string) ([]string, error) {
	if requireStudent(actor) != nil {
		return nil, ErrForbidden
	}
	courseID = strings.TrimSpace(courseID)
	if courseID == "" {
		return nil, ErrInvalidInput
	}
	reader, ok := s.repo.(CourseCompletionReader)
	if !ok {
		return nil, ErrForbidden
	}
	return reader.CompletedCourseLessons(ctx, actor.ID, courseID)
}

type LessonProgressContentResolver interface {
	ResolveLessonProgressTarget(context.Context, string, string, string) (bool, string, int, error)
}
type FoundationLessonProgressResolver interface {
	ResolveFoundationLessonProgressTarget(context.Context, identity.User, string, string) (bool, string, int, error)
}
type CourseLessonProgressResolver interface {
	ResolveCourseLessonProgressTarget(context.Context, identity.User, string, string) (bool, string, int, error)
}

type LessonRewardSink interface {
	OnLessonQualified(ctx context.Context, userID, lessonID, contextType, courseID, topicID string) error
}

type LessonProgressService struct {
	repo       LessonProgressRepository
	foundation FoundationLessonProgressResolver
	course     CourseLessonProgressResolver
	rewards    LessonRewardSink
}

func NewLessonProgressService(repo LessonProgressRepository, content LessonProgressContentResolver, foundation ...FoundationLessonProgressResolver) *LessonProgressService {
	s := &LessonProgressService{repo: repo}
	if len(foundation) > 0 {
		s.foundation = foundation[0]
		s.course, _ = foundation[0].(CourseLessonProgressResolver)
	}
	if s.course == nil {
		s.course, _ = content.(CourseLessonProgressResolver)
	}
	return s
}

func (s *LessonProgressService) WithRewards(sink LessonRewardSink) *LessonProgressService {
	s.rewards = sink
	return s
}

func normalizeLessonContext(in learning.LessonProgressContextInput) (learning.LessonProgressContextInput, error) {
	in.CourseID = strings.TrimSpace(in.CourseID)
	in.TopicID = strings.TrimSpace(in.TopicID)
	switch in.ContextType {
	case learning.LessonProgressCourse:
		if in.CourseID == "" || in.TopicID != "" {
			return in, ErrInvalidInput
		}
	case learning.LessonProgressFoundation:
		if in.TopicID == "" || in.CourseID != "" {
			return in, ErrInvalidInput
		}
	default:
		return in, ErrInvalidInput
	}
	return in, nil
}

func (s *LessonProgressService) validateTarget(ctx context.Context, actor identity.User, lessonID string, in learning.LessonProgressContextInput) (string, int, error) {
	if in.ContextType == learning.LessonProgressFoundation {
		if s.foundation == nil {
			return "", 0, ErrForbidden
		}
		ok, lessonType, duration, err := s.foundation.ResolveFoundationLessonProgressTarget(ctx, actor, in.TopicID, lessonID)
		if err != nil {
			return "", 0, err
		}
		if !ok {
			return "", 0, ErrNotFound
		}
		return lessonType, duration, nil
	}
	if s.course == nil {
		return "", 0, ErrForbidden
	}
	ok, lessonType, duration, err := s.course.ResolveCourseLessonProgressTarget(ctx, actor, in.CourseID, lessonID)
	if err != nil {
		return "", 0, err
	}
	if !ok {
		return "", 0, ErrNotFound
	}
	return lessonType, duration, nil
}

func emptyLessonProgress(lessonID string, in learning.LessonProgressContextInput) learning.LessonProgress {
	return learning.LessonProgress{
		LessonID: lessonID, ContextType: in.ContextType, CourseID: in.CourseID, TopicID: in.TopicID,
		Status: learning.LessonNotStarted,
	}
}

// Never expose a repository result from another reusable lesson placement.
// PostgreSQL already filters these keys; this application guard keeps the
// learner-facing contract fail-closed if a repository implementation regresses.
func progressMatchesScope(out learning.LessonProgress, lessonID string, in learning.LessonProgressContextInput) bool {
	// UUID text is case-insensitive in PostgreSQL, which returns canonical lowercase.
	return strings.EqualFold(out.LessonID, lessonID) &&
		out.ContextType == in.ContextType &&
		strings.EqualFold(out.CourseID, in.CourseID) &&
		strings.EqualFold(out.TopicID, in.TopicID)
}

func (s *LessonProgressService) Get(ctx context.Context, actor identity.User, lessonID string, in learning.LessonProgressContextInput) (learning.LessonProgress, error) {
	if requireStudent(actor) != nil {
		return learning.LessonProgress{}, ErrForbidden
	}
	lessonID = strings.TrimSpace(lessonID)
	if lessonID == "" {
		return learning.LessonProgress{}, ErrInvalidInput
	}
	var err error
	in, err = normalizeLessonContext(in)
	if err != nil {
		return learning.LessonProgress{}, err
	}
	if _, _, err = s.validateTarget(ctx, actor, lessonID, in); err != nil {
		return learning.LessonProgress{}, err
	}
	out, err := s.repo.GetLessonProgress(ctx, actor.ID, lessonID, in.ContextType, in.CourseID, in.TopicID)
	if errors.Is(err, learning.ErrNotFound) {
		return emptyLessonProgress(lessonID, in), nil
	}
	if err != nil {
		return out, err
	}
	if !progressMatchesScope(out, lessonID, in) {
		return learning.LessonProgress{}, ErrNotFound
	}
	return out, nil
}

func (s *LessonProgressService) SaveVideo(ctx context.Context, actor identity.User, lessonID string, in learning.VideoProgressWrite) (learning.LessonProgress, error) {
	if requireStudent(actor) != nil {
		return learning.LessonProgress{}, ErrForbidden
	}
	lessonID = strings.TrimSpace(lessonID)
	if lessonID == "" || in.PositionSeconds < 0 || in.PositionSeconds > 86400 {
		return learning.LessonProgress{}, ErrInvalidInput
	}
	ctxInput, err := normalizeLessonContext(in.LessonProgressContextInput)
	if err != nil {
		return learning.LessonProgress{}, err
	}
	lessonType, duration, err := s.validateTarget(ctx, actor, lessonID, ctxInput)
	if err != nil {
		return learning.LessonProgress{}, err
	}
	if lessonType != "video" {
		return learning.LessonProgress{}, ErrInvalidInput
	}
	if duration > 0 && in.PositionSeconds > duration {
		in.PositionSeconds = duration
	}
	out, err := s.repo.SaveVideoProgress(ctx, actor.ID, lessonID, ctxInput.ContextType, ctxInput.CourseID, ctxInput.TopicID, in.PositionSeconds)
	if err != nil {
		return out, err
	}
	if !progressMatchesScope(out, lessonID, ctxInput) {
		return learning.LessonProgress{}, ErrNotFound
	}
	return out, nil
}

func (s *LessonProgressService) Complete(ctx context.Context, actor identity.User, lessonID string, in learning.LessonProgressContextInput) (learning.LessonProgress, error) {
	if requireStudent(actor) != nil {
		return learning.LessonProgress{}, ErrForbidden
	}
	lessonID = strings.TrimSpace(lessonID)
	if lessonID == "" {
		return learning.LessonProgress{}, ErrInvalidInput
	}
	var err error
	in, err = normalizeLessonContext(in)
	if err != nil {
		return learning.LessonProgress{}, err
	}
	if _, _, err = s.validateTarget(ctx, actor, lessonID, in); err != nil {
		return learning.LessonProgress{}, err
	}
	out, err := s.repo.CompleteLesson(ctx, actor.ID, lessonID, in.ContextType, in.CourseID, in.TopicID)
	if err != nil {
		return out, err
	}
	if !progressMatchesScope(out, lessonID, in) {
		return learning.LessonProgress{}, ErrNotFound
	}
	if s.rewards != nil && out.CompletedAt != nil {
		_ = s.rewards.OnLessonQualified(ctx, actor.ID, lessonID, string(in.ContextType), in.CourseID, in.TopicID)
	}
	return out, nil
}
