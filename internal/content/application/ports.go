package application

import (
	"context"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

// The content repository port is split by capability so a future consumer can
// depend on only the operations it uses. Repository remains the composite used
// by the existing service and keeps all current implementations compatible.

type AuthorScopeStore interface {
	GetTrainerScope(ctx context.Context, userID string) (content.TrainerScope, error)
	SetTrainerScope(ctx context.Context, actorUserID, userID string, pathIDs, subjectIDs []string, permissions *content.TrainerPermissions) (content.TrainerScope, error)
	CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error)
}

type CourseStore interface {
	CreateCourse(ctx context.Context, actorUserID string, write content.CourseWrite) (content.Course, error)
	UpdateCourse(ctx context.Context, actorUserID, courseID string, expectedRevision int, write content.CourseWrite) (content.Course, error)
	SetCourseWorkflow(ctx context.Context, actorUserID, courseID string, expectedRevision int, status content.WorkflowStatus, reviewerNotes string) (content.Course, error)
	SetCoursePublication(ctx context.Context, actorUserID, courseID string, expectedRevision int, published bool) (content.Course, error)
	GetCourse(ctx context.Context, courseID string) (content.Course, error)
	ListCourses(ctx context.Context, query content.ListQuery) (content.CoursePage, error)
	EnrollFreeCourse(ctx context.Context, userID, courseID string) (content.CourseEnrollmentResponse, error)
}

type CourseModuleStore interface {
	CreateCourseModule(ctx context.Context, actorUserID, courseID string, expectedRevision int, title, description string, sortOrder int) (content.CourseModule, int, error)
	UpdateCourseModule(ctx context.Context, actorUserID, courseID, moduleID string, expectedRevision int, title, description, status string, sortOrder int) (content.CourseModule, int, error)
	ListCourseModules(ctx context.Context, courseID string) ([]content.CourseModule, error)
	PlaceCourseLesson(ctx context.Context, actorUserID, courseID, moduleID, lessonID string, expectedRevision, sortOrder int, preview bool) (int, error)
	RemoveCourseLesson(ctx context.Context, actorUserID, courseID, moduleID, lessonID string, expectedRevision int) (int, error)
}

type LessonStore interface {
	CreateLesson(ctx context.Context, actorUserID string, write content.LessonWrite) (content.Lesson, error)
	UpdateLesson(ctx context.Context, actorUserID, lessonID string, expectedRevision int, write content.LessonWrite) (content.Lesson, error)
	SetLessonWorkflow(ctx context.Context, actorUserID, lessonID string, expectedRevision int, status content.WorkflowStatus, reviewerNotes string) (content.Lesson, error)
	GetLesson(ctx context.Context, lessonID string) (content.Lesson, error)
	ListLessons(ctx context.Context, query content.ListQuery) (content.LessonPage, error)
}

type LibraryItemStore interface {
	CreateLibraryItem(ctx context.Context, actorUserID string, write content.LibraryWrite) (content.LibraryItem, error)
	UpdateLibraryItem(ctx context.Context, actorUserID, itemID string, expectedRevision int, write content.LibraryWrite) (content.LibraryItem, error)
	SetLibraryWorkflow(ctx context.Context, actorUserID, itemID string, expectedRevision int, status content.WorkflowStatus, reviewerNotes string) (content.LibraryItem, error)
	GetLibraryItem(ctx context.Context, itemID string) (content.LibraryItem, error)
	ListLibraryItems(ctx context.Context, query content.ListQuery) (content.LibraryPage, error)
}

type FoundationTopicStore interface {
	CreateTopic(ctx context.Context, actorUserID string, write content.TopicWrite) (content.FoundationTopic, error)
	UpdateTopic(ctx context.Context, actorUserID, topicID string, expectedRevision int, write content.TopicWrite) (content.FoundationTopic, error)
	GetTopic(ctx context.Context, topicID string) (content.FoundationTopic, error)
	ListTopics(ctx context.Context, query content.TopicQuery) (content.TopicPage, error)
	ListTopicPlacements(ctx context.Context, topicID string) (content.FoundationPlacements, error)
}

type TopicLinkStore interface {
	LinkTopicLesson(ctx context.Context, actorUserID, topicID, lessonID string, expectedRevision, sortOrder int) (int, error)
	UnlinkTopicLesson(ctx context.Context, actorUserID, topicID, lessonID string, expectedRevision int) (int, error)
	LinkTopicLibrary(ctx context.Context, actorUserID, topicID, itemID string, expectedRevision, sortOrder int) (int, error)
	UnlinkTopicLibrary(ctx context.Context, actorUserID, topicID, itemID string, expectedRevision int) (int, error)
}

type LearnerContentReader interface {
	GetLearningSpace(ctx context.Context, pathID, subjectID string, limit int) (content.LearningSpace, error)
	GetLearnerCourse(ctx context.Context, courseID string) (content.LearnerCourse, error)
	GetLearnerCourseLesson(ctx context.Context, courseID, lessonID string) (content.LearnerLessonDetail, error)
	GetLearnerTopic(ctx context.Context, topicID string) (content.LearnerTopic, error)
}

type Repository interface {
	AuthorScopeStore
	CourseStore
	CourseModuleStore
	LessonStore
	LibraryItemStore
	FoundationTopicStore
	TopicLinkStore
	LearnerContentReader
}
