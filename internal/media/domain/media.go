package domain

import "time"

type Status string

const (
	StatusPendingUpload   Status = "pending_upload"
	StatusActive          Status = "active"
	StatusOrphanCandidate Status = "orphan_candidate"
	StatusArchived        Status = "archived"
)

type UploadKind string

const (
	UploadQuestionImage       UploadKind = "question_image"
	UploadQuestionImportImage UploadKind = "question_import_image"
	UploadQuestionSourcePage  UploadKind = "question_source_page"
	UploadExplanationAudio    UploadKind = "explanation_audio"
	UploadLibraryDocument     UploadKind = "library_document"
	UploadCourseThumbnail     UploadKind = "course_thumbnail"
	UploadCourseDocument      UploadKind = "course_document"
	UploadLessonVideo         UploadKind = "lesson_video"
)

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
