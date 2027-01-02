package application

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type foundationLessonRepository interface {
	GetLearnerFoundationLesson(context.Context, string, string) (content.FoundationLessonDetail, error)
}
type foundationAccessResolver interface {
	CheckFoundationAccess(context.Context, string, string, string) (commerce.AccessDecision, error)
}

type libraryAccessResolver interface {
	CheckLibraryAccess(context.Context, string, string, string) (commerce.AccessDecision, error)
}

type learnerLibraryDownloadRepository interface {
	GetLearnerLibraryDownload(context.Context, string) (content.LearnerLibraryDownload, error)
}

func (s *Service) LearnerLibraryDownloadURL(ctx context.Context, actor identity.User, itemID string) (string, error) {
	if strings.TrimSpace(actor.ID) == "" {
		return "", ErrForbidden
	}
	itemID = strings.TrimSpace(itemID)
	if itemID == "" {
		return "", ErrInvalidInput
	}
	repo, ok := s.repo.(learnerLibraryDownloadRepository)
	if !ok {
		return "", content.ErrNotFound
	}
	row, err := repo.GetLearnerLibraryDownload(ctx, itemID)
	if err != nil {
		return "", err
	}
	if row.IsLocked && !actor.HasRole(identity.RoleAdmin) {
		access, ok := s.courseAccess.(libraryAccessResolver)
		if !ok {
			return "", ErrForbidden
		}
		decision, err := access.CheckLibraryAccess(ctx, actor.ID, row.PathID, row.SubjectID)
		if err != nil {
			return "", err
		}
		if !decision.Allowed {
			return "", ErrForbidden
		}
	}
	if row.PrimaryAssetID != "" {
		if s.mediaPresigner == nil {
			return "", content.ErrConflict
		}
		return s.mediaPresigner.PresignGet(ctx, row.PrimaryAssetID, 5*time.Minute)
	}
	if row.ExternalURL != "" {
		return row.ExternalURL, nil
	}
	return "", content.ErrNotFound
}

func (s *Service) applyLibraryAccess(ctx context.Context, actor identity.User, pathID, subjectID string, rows []content.LearnerLibrarySummary) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if strings.TrimSpace(actor.ID) == "" {
		for i := range rows {
			rows[i].ExternalURL = ""
		}
		return nil
	}
	urls := make([]string, len(rows))
	locked := false
	for i := range rows {
		if rows[i].IsLocked {
			urls[i] = rows[i].ExternalURL
			rows[i].ExternalURL = ""
			locked = true
		}
	}
	if !locked || strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleStudent) {
		return nil
	}
	access, ok := s.courseAccess.(libraryAccessResolver)
	if !ok {
		return nil
	}
	decision, err := access.CheckLibraryAccess(ctx, actor.ID, pathID, subjectID)
	if err != nil {
		return err
	}
	if decision.Allowed {
		for i := range rows {
			if rows[i].IsLocked {
				rows[i].ExternalURL = urls[i]
				rows[i].IsLocked = false
			}
		}
	}
	return nil
}

// LearnerFoundationLesson resolves an exact topic-to-lesson placement before
// exposing lesson content. A locked topic or lesson requires an entitlement.
func (s *Service) LearnerFoundationLesson(ctx context.Context, actor identity.User, topicID, lessonID string) (content.LearnerLessonDetail, error) {
	topicID, lessonID = strings.TrimSpace(topicID), strings.TrimSpace(lessonID)
	if topicID == "" || lessonID == "" {
		return content.LearnerLessonDetail{}, ErrInvalidInput
	}
	repo, ok := s.repo.(foundationLessonRepository)
	if !ok {
		return content.LearnerLessonDetail{}, ErrForbidden
	}
	row, err := repo.GetLearnerFoundationLesson(ctx, topicID, lessonID)
	if err != nil {
		return content.LearnerLessonDetail{}, err
	}
	if !strings.EqualFold(row.TopicID, topicID) || !strings.EqualFold(row.Lesson.ID, lessonID) || strings.TrimSpace(row.PathID) == "" || strings.TrimSpace(row.SubjectID) == "" {
		return content.LearnerLessonDetail{}, ErrForbidden
	}
	// Retain the existing staff view for legacy content. A new private
	// uploaded video in a locked placement requires scoped teacher authority
	// before the staff bypass can reach the signer.
	if actor.HasRole(identity.RoleAdmin) || actor.HasRole(identity.RoleTeacher) {
		if row.Lesson.VideoSource == "upload" && (row.TopicLocked || row.Lesson.IsLocked) && !actor.HasRole(identity.RoleAdmin) {
			if err := s.requireAuthorScope(ctx, actor, row.PathID, row.SubjectID); err != nil {
				return content.LearnerLessonDetail{}, err
			}
		}
		if err := s.resolveUploadedVideoURL(ctx, &row.Lesson); err != nil {
			return content.LearnerLessonDetail{}, err
		}
		return row.Lesson, nil
	}
	// If the topic or lesson is locked, student must be authenticated and entitled
	if row.TopicLocked || row.Lesson.IsLocked {
		if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleStudent) {
			return content.LearnerLessonDetail{}, ErrForbidden
		}
		access, ok := s.courseAccess.(foundationAccessResolver)
		if !ok {
			return content.LearnerLessonDetail{}, ErrForbidden
		}
		decision, err := access.CheckFoundationAccess(ctx, actor.ID, row.PathID, row.SubjectID)
		if err != nil {
			return content.LearnerLessonDetail{}, err
		}
		if !decision.Allowed {
			return content.LearnerLessonDetail{}, ErrForbidden
		}
	}
	if err := s.resolveUploadedVideoURL(ctx, &row.Lesson); err != nil {
		return content.LearnerLessonDetail{}, err
	}
	return row.Lesson, nil
}

// ResolveFoundationLessonProgressTarget shares the reader's entitlement check.
func (s *Service) ResolveFoundationLessonProgressTarget(ctx context.Context, actor identity.User, topicID, lessonID string) (bool, string, int, error) {
	row, err := s.LearnerFoundationLesson(ctx, actor, topicID, lessonID)
	if errors.Is(err, content.ErrNotFound) || errors.Is(err, ErrForbidden) {
		return false, "", 0, nil
	}
	if err != nil {
		return false, "", 0, err
	}
	return true, string(row.LessonType), row.DurationSeconds, nil
}

func (s *Service) LearningSpace(ctx context.Context, actor identity.User, pathID, subjectID string, limit int) (content.LearningSpace, error) {
	pathID = strings.TrimSpace(pathID)
	subjectID = strings.TrimSpace(subjectID)
	if limit == 0 {
		limit = 24
	}
	if pathID == "" || subjectID == "" || limit < 1 || limit > 50 {
		return content.LearningSpace{}, ErrInvalidInput
	}
	row, err := s.repo.GetLearningSpace(ctx, pathID, subjectID, limit)
	if err != nil {
		return content.LearningSpace{}, err
	}
	// A learner may switch subjects while a request is in flight. Never return
	// another path/subject's catalog as a successful response for this scope.
	if row.PathID != pathID || row.SubjectID != subjectID {
		return content.LearningSpace{}, content.ErrConflict
	}
	// Preserve the configured price class before entitlement opens a paid topic.
	for i := range row.Foundation {
		row.Foundation[i].IsFree = !row.Foundation[i].IsLocked
	}
	if strings.TrimSpace(actor.ID) != "" && actor.HasRole(identity.RoleStudent) {
		for _, topic := range row.Foundation {
			if topic.IsLocked {
				if access, ok := s.courseAccess.(foundationAccessResolver); ok {
					decision, err := access.CheckFoundationAccess(ctx, actor.ID, pathID, subjectID)
					if err != nil {
						return content.LearningSpace{}, err
					}
					if decision.Allowed {
						for i := range row.Foundation {
							row.Foundation[i].IsLocked = false
						}
					}
				}
				break
			}
		}
	}
	if err := s.applyLibraryAccess(ctx, actor, pathID, subjectID, row.LibraryItems); err != nil {
		return content.LearningSpace{}, err
	}
	return row, nil
}

func (s *Service) LearnerCourse(ctx context.Context, actor identity.User, courseID string) (content.LearnerCourse, error) {
	courseID = strings.TrimSpace(courseID)
	if courseID == "" {
		return content.LearnerCourse{}, ErrInvalidInput
	}
	row, err := s.repo.GetLearnerCourse(ctx, courseID)
	if err != nil {
		return content.LearnerCourse{}, err
	}
	if err := s.applyCourseAccess(ctx, actor, &row); err != nil {
		return content.LearnerCourse{}, err
	}
	return row, nil
}

func (s *Service) LearnerTopic(ctx context.Context, actor identity.User, topicID string) (content.LearnerTopic, error) {
	topicID = strings.TrimSpace(topicID)
	if topicID == "" {
		return content.LearnerTopic{}, ErrInvalidInput
	}
	row, err := s.repo.GetLearnerTopic(ctx, topicID)
	if err != nil {
		return content.LearnerTopic{}, err
	}
	row.Topic.IsFree = !row.Topic.IsLocked
	if row.Topic.IsLocked && strings.TrimSpace(actor.ID) != "" && actor.HasRole(identity.RoleStudent) {
		if access, ok := s.courseAccess.(foundationAccessResolver); ok {
			decision, err := access.CheckFoundationAccess(ctx, actor.ID, row.PathID, row.SubjectID)
			if err != nil {
				return content.LearnerTopic{}, err
			}
			if decision.Allowed {
				row.Topic.IsLocked = false
			}
		}
	}
	if err := s.applyLibraryAccess(ctx, actor, row.PathID, row.SubjectID, row.LibraryItems); err != nil {
		return content.LearnerTopic{}, err
	}
	return row, nil
}

func (s *Service) LearnerCourseLesson(ctx context.Context, actor identity.User, courseID, lessonID string) (content.LearnerLessonDetail, error) {
	row, err := s.authorizedCourseLesson(ctx, actor, courseID, lessonID)
	if err != nil {
		return content.LearnerLessonDetail{}, err
	}
	if err := s.resolveUploadedVideoURL(ctx, &row); err != nil {
		return content.LearnerLessonDetail{}, err
	}
	return row, nil
}

// authorizedCourseLesson shares exact placement and entitlement checks without
// issuing a media URL for requests that only need the lesson definition.
func (s *Service) authorizedCourseLesson(ctx context.Context, actor identity.User, courseID, lessonID string) (content.LearnerLessonDetail, error) {
	courseID = strings.TrimSpace(courseID)
	lessonID = strings.TrimSpace(lessonID)
	if courseID == "" || lessonID == "" {
		return content.LearnerLessonDetail{}, ErrInvalidInput
	}
	row, err := s.repo.GetLearnerCourseLesson(ctx, courseID, lessonID)
	if err != nil {
		return content.LearnerLessonDetail{}, err
	}
	if err := s.checkCourseLessonAccess(ctx, actor, courseID, row); err != nil {
		return content.LearnerLessonDetail{}, err
	}
	return row, nil
}

func (s *Service) resolveUploadedVideoURL(ctx context.Context, detail *content.LearnerLessonDetail) error {
	if detail == nil {
		return nil
	}
	if detail.VideoSource != "upload" {
		return nil
	}
	if detail.LessonType != content.LessonVideo || strings.TrimSpace(detail.VideoURL) != "" || len(detail.AssetIDs) != 1 || strings.TrimSpace(detail.AssetIDs[0]) == "" {
		return content.ErrConflict
	}
	if s.mediaPresigner == nil {
		return content.ErrConflict
	}
	signed, err := s.mediaPresigner.PresignGet(ctx, strings.TrimSpace(detail.AssetIDs[0]), 15*time.Minute)
	if err != nil {
		return err
	}
	if strings.TrimSpace(signed) == "" {
		return content.ErrConflict
	}
	detail.VideoURL = signed
	return nil
}

// attachStaffPreviewVideoURL issues the same short-lived signed URL the
// learner path uses, but into PreviewVideoURL so reopening the lesson editor
// (or the owner preview) can play an uploaded video whose canonical VideoURL
// is empty by contract. Callers must already have authorized the staff actor.
// Best-effort: a signer outage or malformed association leaves the preview
// empty instead of blocking editing, workflow or placement reads.
func (s *Service) attachStaffPreviewVideoURL(ctx context.Context, row *content.Lesson) {
	if row == nil || s.mediaPresigner == nil {
		return
	}
	if row.LessonType != content.LessonVideo || row.VideoSource != "upload" ||
		strings.TrimSpace(row.VideoURL) != "" || len(row.AssetIDs) != 1 ||
		strings.TrimSpace(row.AssetIDs[0]) == "" {
		return
	}
	signed, err := s.mediaPresigner.PresignGet(ctx, strings.TrimSpace(row.AssetIDs[0]), 15*time.Minute)
	if err != nil || strings.TrimSpace(signed) == "" {
		return
	}
	row.PreviewVideoURL = signed
}

func (s *Service) LearnerCourseFileDownloadURL(ctx context.Context, actor identity.User, courseID, assetID string) (string, error) {
	courseID = strings.TrimSpace(courseID)
	assetID = strings.TrimSpace(assetID)
	if courseID == "" || assetID == "" || strings.TrimSpace(actor.ID) == "" {
		return "", ErrForbidden
	}
	course, err := s.LearnerCourse(ctx, actor, courseID)
	if err != nil {
		return "", err
	}
	if len(course.Course.Presentation) == 0 {
		return "", content.ErrNotFound
	}
	var pres struct {
		Files []struct {
			AssetID string `json:"assetId"`
			Access  string `json:"access"`
		} `json:"files"`
	}
	if err := json.Unmarshal(course.Course.Presentation, &pres); err != nil {
		return "", content.ErrNotFound
	}
	for _, f := range pres.Files {
		if strings.TrimSpace(f.AssetID) != assetID {
			continue
		}
		if f.Access != "free_preview" && !course.AccessAllowed && !actor.HasRole(identity.RoleAdmin) {
			if !actor.HasRole(identity.RoleTeacher) {
				return "", ErrForbidden
			}
			if err := s.requireAuthorScope(ctx, actor, course.PathID, course.SubjectID); err != nil {
				return "", err
			}
		}
		if s.mediaPresigner == nil {
			return "", content.ErrConflict
		}
		return s.mediaPresigner.PresignGet(ctx, assetID, 5*time.Minute)
	}
	return "", content.ErrNotFound
}

// ResolveCourseLessonProgressTarget applies the same entitlement and preview
// rules to progress as to the learner's actual lesson read.
func (s *Service) ResolveCourseLessonProgressTarget(ctx context.Context, actor identity.User, courseID, lessonID string) (bool, string, int, error) {
	if strings.TrimSpace(actor.ID) == "" {
		return false, "", 0, nil
	}
	row, err := s.LearnerCourseLesson(ctx, actor, courseID, lessonID)
	if errors.Is(err, content.ErrNotFound) || errors.Is(err, ErrForbidden) {
		return false, "", 0, nil
	}
	if err != nil {
		return false, "", 0, err
	}
	return true, string(row.LessonType), row.DurationSeconds, nil
}
