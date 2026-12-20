package domain

import (
	"strings"
	"time"
)

type Status string

const (
	StatusPendingUpload   Status = "pending_upload"
	StatusActive          Status = "active"
	StatusOrphanCandidate Status = "orphan_candidate"
	StatusArchived        Status = "archived"
)

type UploadKind string

const (
	UploadQuestionImage        UploadKind = "question_image"
	UploadQuestionImportImage  UploadKind = "question_import_image"
	UploadQuestionSharedFigure UploadKind = "question_shared_figure"
	UploadQuestionSourcePage   UploadKind = "question_source_page"
	UploadExplanationAudio     UploadKind = "explanation_audio"
	UploadLibraryDocument      UploadKind = "library_document"
	UploadCourseThumbnail      UploadKind = "course_thumbnail"
	UploadCourseDocument       UploadKind = "course_document"
	UploadLessonVideo          UploadKind = "lesson_video"
)

// IsPrivateObjectKey is the single source of truth for private R2 bucket routing
// and public URL suppression across media application and storage providers.
func IsPrivateObjectKey(objectKey string) bool {
	trimmed := strings.TrimLeft(strings.TrimSpace(objectKey), "/")
	return strings.HasPrefix(trimmed, "library/documents/") ||
		strings.HasPrefix(trimmed, "question-sources/") ||
		strings.HasPrefix(trimmed, "courses/documents/") ||
		strings.HasPrefix(trimmed, "courses/videos/")
}

type Asset struct {
	ID              string
	ObjectKey       string
	PublicURL       string
	MimeType        string
	SizeBytes       int64
	SHA256          string
	Version         int
	Status          Status
	CreatedBy       string
	UploadExpiresAt *time.Time
	VerifiedAt      *time.Time
	CreatedAt       time.Time
}

type UploadTarget struct {
	URL        string
	Method     string
	Headers    map[string]string
	FormFields map[string]string
	ExpiresAt  time.Time
}

type ObjectInfo struct {
	Exists    bool
	SizeBytes int64
	MimeType  string
	SHA256    string
}

type ReserveRequest struct {
	ObjectKey       string
	PublicURL       string
	MimeType        string
	SizeBytes       int64
	SHA256          string
	UploadExpiresAt time.Time
}
