package domain

import (
	"io"
	"strconv"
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
	UploadQuestionDraftFigure  UploadKind = "question_draft_figure"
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
	return IsDraftFigureKey(trimmed) || IsQuarantineKey(trimmed) || IsStagedKey(trimmed) || strings.HasPrefix(trimmed, "library/documents/") ||
		strings.HasPrefix(trimmed, "question-sources/") ||
		strings.HasPrefix(trimmed, "courses/documents/") ||
		strings.HasPrefix(trimmed, "courses/videos/")
}

// QuarantinePrefix namespaces direct uploads that have not been verified yet.
// Bytes land here (private bucket, no public URL) and are promoted server-side
// to the final key only after size, SHA-256 and content checks pass, so a
// presigned PUT can never create or replace a public/active object.
const QuarantinePrefix = "quarantine/v1/"

func IsQuarantineKey(key string) bool {
	return strings.HasPrefix(strings.TrimLeft(strings.TrimSpace(key), "/"), QuarantinePrefix)
}

func QuarantineKeyFor(finalKey string) string {
	trimmed := strings.TrimLeft(strings.TrimSpace(finalKey), "/")
	if IsQuarantineKey(trimmed) {
		return trimmed
	}
	return QuarantinePrefix + trimmed
}

// StagedPrefix namespaces the server-only copy made while quarantined bytes
// are being verified. The quarantine key stays client-writable for the whole
// presigned PUT window, so verified bytes must never be promoted from it:
// a reused PUT could swap the object between verification and copy
// (TOCTOU). Instead the verification stream itself is written to a unique
// staged key that no presign is ever issued for, and only that staged copy
// — byte-identical to what was hashed — is promoted to the final key.
const StagedPrefix = "staging/v1/"

func IsStagedKey(key string) bool {
	return strings.HasPrefix(strings.TrimLeft(strings.TrimSpace(key), "/"), StagedPrefix)
}

// StagedKeyFor builds a unique staged key for one completion attempt. The
// caller supplies an unguessable random token; the final key suffix is only
// for operator visibility in the private bucket.
func StagedKeyFor(finalKey, token string) string {
	return StagedPrefix + token + "/" + strings.TrimLeft(strings.TrimSpace(finalKey), "/")
}

// StagedObjectWriter receives the exact bytes being verified. Commit makes
// the staged object durable; Abort discards the in-flight write. Neither
// may expose the bytes under any client-reachable key.
type StagedObjectWriter interface {
	io.Writer
	Commit() error
	Abort() error
}

const DraftFigurePrefix = "question-drafts/figures/v1/"

func IsDraftFigureKey(key string) bool {
	return strings.HasPrefix(strings.TrimLeft(strings.TrimSpace(key), "/"), DraftFigurePrefix)
}

// DraftFigureScope encodes a single question revision, not a question code or role.
func DraftFigureScope(questionID string, revision int) string {
	return DraftFigurePrefix + questionID + "/" + strconv.Itoa(revision) + "/"
}

func DraftFigurePath(id string) string { return "/api/v1/media/question-figures/" + id }

func IsReleasedDraftFigure(asset Asset) bool {
	return IsDraftFigureKey(asset.ObjectKey) && asset.ID != "" && asset.PublicURL == DraftFigurePath(asset.ID)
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
