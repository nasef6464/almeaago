package application

import (
	"context"
	"errors"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

var (
	ErrInvalidInput = errors.New("invalid media input")
	ErrForbidden    = errors.New("media operation forbidden")
)

type Repository interface {
	FindLiveBySHA(ctx context.Context, sha256 string) (media.Asset, error)
	Reserve(ctx context.Context, actorUserID string, request media.ReserveRequest) (media.Asset, error)
	RefreshPending(ctx context.Context, actorUserID, assetID string, expiresAt time.Time) (media.Asset, error)
	Get(ctx context.Context, assetID string) (media.Asset, error)
	Activate(ctx context.Context, actorUserID, assetID string, info media.ObjectInfo) (media.Asset, error)
}

type Provider interface {
	Available() bool
	PresignPut(objectKey, mimeType, sha256 string, expires time.Duration) (media.UploadTarget, error)
	Head(ctx context.Context, objectKey string) (media.ObjectInfo, error)
	PublicURL(objectKey string) string
}

type getPresigner interface {
	PresignGet(objectKey string, expires time.Duration) (string, error)
}

type Service struct {
	repo       Repository
	provider   Provider
	maxUpload  int64
	presignTTL time.Duration
}

func NewService(repo Repository, provider Provider, maxUpload int64, presignTTL time.Duration) *Service {
	return &Service{repo: repo, provider: provider, maxUpload: maxUpload, presignTTL: presignTTL}
}

type PresignInput struct {
	Kind         media.UploadKind `json:"kind"`
	QuestionCode string           `json:"questionCode"`
	SHA256       string           `json:"sha256"`
	MimeType     string           `json:"mimeType"`
	SizeBytes    int64            `json:"sizeBytes"`
}

type PresignResult struct {
	Asset          media.Asset
	UploadRequired bool
	Target         *media.UploadTarget
}

func (s *Service) Presign(ctx context.Context, actor identity.User, input PresignInput) (PresignResult, error) {
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return PresignResult{}, ErrForbidden
	}
	if input.Kind == media.UploadQuestionDraftFigure && !actor.HasRole(identity.RoleAdmin) {
		return PresignResult{}, ErrForbidden
	}
	if s.provider == nil || !s.provider.Available() {
		return PresignResult{}, media.ErrUnavailable
	}
	normalized, ext, err := s.normalizePresign(input)
	if err != nil {
		return PresignResult{}, err
	}

	expectedKey := objectKey(normalized.Kind, normalized.QuestionCode, normalized.SHA256, ext)
	if media.IsDraftFigureKey(expectedKey) {
		// Do not reserve or upload unless the provider routes this key privately
		// and supports the later authorized preview and release URLs.
		if _, ok := s.provider.(getPresigner); !ok || s.provider.PublicURL(expectedKey) != "" {
			return PresignResult{}, media.ErrUnavailable
		}
	}
	existing, err := s.repo.FindLiveBySHA(ctx, normalized.SHA256)
	if err == nil {
		return s.presignExisting(ctx, actor, existing, normalized, expectedKey)
	}
	if !errors.Is(err, media.ErrNotFound) {
		return PresignResult{}, err
	}

	expiresAt := time.Now().UTC().Add(s.presignTTL)
	publicURL := ""
	if !media.IsPrivateObjectKey(expectedKey) {
		publicURL = s.provider.PublicURL(expectedKey)
	}
	asset, err := s.repo.Reserve(ctx, actor.ID, media.ReserveRequest{
		ObjectKey:       expectedKey,
		PublicURL:       publicURL,
		MimeType:        normalized.MimeType,
		SizeBytes:       normalized.SizeBytes,
		SHA256:          normalized.SHA256,
		UploadExpiresAt: expiresAt,
	})
	if errors.Is(err, media.ErrConflict) {
		existing, findErr := s.repo.FindLiveBySHA(ctx, normalized.SHA256)
		if findErr != nil {
			return PresignResult{}, err
		}
		return s.presignExisting(ctx, actor, existing, normalized, expectedKey)
	}
	if err != nil {
		return PresignResult{}, err
	}
	target, err := s.provider.PresignPut(asset.ObjectKey, asset.MimeType, asset.SHA256, s.presignTTL)
	if err != nil {
		return PresignResult{}, err
	}
	return PresignResult{Asset: asset, UploadRequired: true, Target: &target}, nil
}

func (s *Service) presignExisting(ctx context.Context, actor identity.User, asset media.Asset, input PresignInput, expectedObjectKey string) (PresignResult, error) {
	if asset.SizeBytes != input.SizeBytes || !sameMime(asset.MimeType, input.MimeType) ||
		media.IsPrivateObjectKey(asset.ObjectKey) != media.IsPrivateObjectKey(expectedObjectKey) ||
		media.IsDraftFigureKey(asset.ObjectKey) != media.IsDraftFigureKey(expectedObjectKey) {
		return PresignResult{}, media.ErrConflict
	}
	if asset.Status == media.StatusActive {
		if input.Kind == media.UploadLessonVideo && !media.CanAttachLessonVideo(asset, actor.ID, actor.HasRole(identity.RoleAdmin)) {
			return PresignResult{}, media.ErrConflict
		}
		return PresignResult{Asset: asset, UploadRequired: false}, nil
	}
	if asset.Status != media.StatusPendingUpload {
		return PresignResult{}, media.ErrConflict
	}
	if !hasExpectedPublicURL(asset, s.provider) {
		return PresignResult{}, media.ErrConflict
	}
	if asset.CreatedBy != actor.ID && !actor.HasRole(identity.RoleAdmin) {
		return PresignResult{}, ErrForbidden
	}
	expiresAt := time.Now().UTC().Add(s.presignTTL)
	refreshed, err := s.repo.RefreshPending(ctx, actor.ID, asset.ID, expiresAt)
	if err != nil {
		return PresignResult{}, err
	}
	target, err := s.provider.PresignPut(refreshed.ObjectKey, refreshed.MimeType, refreshed.SHA256, s.presignTTL)
	if err != nil {
		return PresignResult{}, err
	}
	return PresignResult{Asset: refreshed, UploadRequired: true, Target: &target}, nil
}

func (s *Service) Complete(ctx context.Context, actor identity.User, assetID string) (media.Asset, error) {
	assetID = strings.TrimSpace(assetID)
	if assetID == "" || strings.TrimSpace(actor.ID) == "" {
		return media.Asset{}, ErrInvalidInput
	}
	asset, err := s.repo.Get(ctx, assetID)
	if err != nil {
		return media.Asset{}, err
	}
	if media.IsDraftFigureKey(asset.ObjectKey) && !actor.HasRole(identity.RoleAdmin) {
		return media.Asset{}, ErrForbidden
	}

	if asset.Status == media.StatusActive {
		return asset, nil
	}
	if asset.Status != media.StatusPendingUpload {
		return media.Asset{}, media.ErrConflict
	}
	if asset.CreatedBy != actor.ID && !actor.HasRole(identity.RoleAdmin) {
		return media.Asset{}, ErrForbidden
	}
	// A direct-upload authorization is intentionally short-lived. Completion after the
	// recorded signed PUT window (or without a recorded expiry) must fail closed before
	// we inspect provider state; otherwise an old leaked URL/object could be promoted.
	if asset.UploadExpiresAt == nil || !time.Now().UTC().Before(asset.UploadExpiresAt.UTC()) {
		return media.Asset{}, media.ErrConflict
	}
	if s.provider == nil || !s.provider.Available() {
		return media.Asset{}, media.ErrUnavailable
	}
	// A pending reservation binds its public URL to the provider that created it.
	// Never activate a Cloudinary object while leaving an old R2 URL on the row.
	if !hasExpectedPublicURL(asset, s.provider) {
		return media.Asset{}, media.ErrConflict
	}
	info, err := s.provider.Head(ctx, asset.ObjectKey)
	if err != nil {
		return media.Asset{}, err
	}
	if !info.Exists || info.SizeBytes != asset.SizeBytes || !sameMime(info.MimeType, asset.MimeType) ||
		!strings.EqualFold(strings.TrimSpace(info.SHA256), asset.SHA256) {
		return media.Asset{}, media.ErrConflict
	}
	return s.repo.Activate(ctx, actor.ID, asset.ID, info)
}

func hasExpectedPublicURL(asset media.Asset, provider Provider) bool {
	expected := provider.PublicURL(asset.ObjectKey)
	if media.IsPrivateObjectKey(asset.ObjectKey) {
		return asset.PublicURL == "" && expected == ""
	}
	return asset.PublicURL != "" && asset.PublicURL == expected
}

func (s *Service) Get(ctx context.Context, actor identity.User, assetID string) (media.Asset, error) {
	if strings.TrimSpace(actor.ID) == "" || strings.TrimSpace(assetID) == "" {
		return media.Asset{}, ErrForbidden
	}
	asset, err := s.repo.Get(ctx, strings.TrimSpace(assetID))
	if err != nil {
		return media.Asset{}, err
	}
	if media.IsDraftFigureKey(asset.ObjectKey) && !actor.HasRole(identity.RoleAdmin) &&
		!(asset.Status == media.StatusActive && media.IsReleasedDraftFigure(asset)) {
		return media.Asset{}, media.ErrNotFound
	}

	if asset.Status == media.StatusActive {
		return asset, nil
	}
	if actor.HasRole(identity.RoleAdmin) || asset.CreatedBy == actor.ID {
		return asset, nil
	}
	return media.Asset{}, media.ErrNotFound
}

func (s *Service) PresignGet(ctx context.Context, assetID string, expires time.Duration) (string, error) {
	assetID = strings.TrimSpace(assetID)
	if assetID == "" {
		return "", ErrInvalidInput
	}
	asset, err := s.repo.Get(ctx, assetID)
	if err != nil {
		return "", err
	}
	if asset.Status != media.StatusActive || media.IsDraftFigureKey(asset.ObjectKey) {
		return "", media.ErrNotFound
	}
	presigner, ok := s.provider.(getPresigner)
	if !ok {
		return "", media.ErrUnavailable
	}
	return presigner.PresignGet(asset.ObjectKey, expires)
}

func (s *Service) normalizePresign(input PresignInput) (PresignInput, string, error) {
	input.QuestionCode = strings.TrimSpace(input.QuestionCode)
	input.SHA256 = strings.ToLower(strings.TrimSpace(input.SHA256))
	input.MimeType = canonicalMime(input.MimeType)
	if input.SizeBytes <= 0 || input.SizeBytes > s.maxUpload || !validSHA256(input.SHA256) {
		return PresignInput{}, "", ErrInvalidInput
	}
	if input.Kind == media.UploadQuestionSharedFigure {
		if input.QuestionCode != "" && !validQuestionCode(input.QuestionCode) {
			return PresignInput{}, "", ErrInvalidInput
		}
		// Content-addressed key stays independent of any question code so figures deduplicate globally.
		input.QuestionCode = ""
	} else if !validQuestionCode(input.QuestionCode) {
		return PresignInput{}, "", ErrInvalidInput
	}

	var ext string
	switch input.Kind {
	case media.UploadQuestionDraftFigure:
		if input.MimeType != "image/webp" {
			return PresignInput{}, "", ErrInvalidInput
		}
		ext = "webp"
	case media.UploadQuestionImage, media.UploadQuestionImportImage, media.UploadQuestionSharedFigure, media.UploadCourseThumbnail:
		switch input.MimeType {
		case "image/jpeg":
			ext = "jpg"
		case "image/png":
			ext = "png"
		case "image/webp":
			ext = "webp"
		default:
			return PresignInput{}, "", ErrInvalidInput
		}
	case media.UploadQuestionSourcePage:
		switch input.MimeType {
		case "image/jpeg":
			ext = "jpg"
		case "image/png":
			ext = "png"
		case "image/webp":
			ext = "webp"
		case "application/pdf":
			ext = "pdf"
		default:
			return PresignInput{}, "", ErrInvalidInput
		}
	case media.UploadExplanationAudio:
		switch input.MimeType {
		case "audio/mpeg":
			ext = "mp3"
		case "audio/mp4":
			ext = "m4a"
		case "audio/webm":
			ext = "webm"
		case "audio/ogg":
			ext = "ogg"
		default:
			return PresignInput{}, "", ErrInvalidInput
		}
	case media.UploadLibraryDocument, media.UploadCourseDocument:
		switch input.MimeType {
		case "application/pdf":
			ext = "pdf"
		default:
			return PresignInput{}, "", ErrInvalidInput
		}
	case media.UploadLessonVideo:
		switch input.MimeType {
		case "video/mp4":
			ext = "mp4"
		case "video/webm":
			ext = "webm"
		default:
			return PresignInput{}, "", ErrInvalidInput
		}
	default:
		return PresignInput{}, "", ErrInvalidInput
	}
	return input, ext, nil
}

func objectKey(kind media.UploadKind, questionCode, sha256, ext string) string {
	if kind == media.UploadQuestionDraftFigure {
		return media.DraftFigurePrefix + sha256 + "." + ext
	}
	if kind == media.UploadQuestionSharedFigure {
		return "questions/shared/v1/" + sha256 + "." + ext
	}
	prefix := "questions/v2"
	if kind == media.UploadQuestionSourcePage {
		prefix = "question-sources/v2"
	} else if kind == media.UploadExplanationAudio {
		prefix = "questions/audio/v1"
	} else if kind == media.UploadLibraryDocument {
		prefix = "library/documents/v1"
	} else if kind == media.UploadCourseThumbnail {
		prefix = "courses/thumbnails/v1"
	} else if kind == media.UploadCourseDocument {
		prefix = "courses/documents/v1"
	} else if kind == media.UploadLessonVideo {
		prefix = "courses/videos/v1"
	}
	return prefix + "/" + questionCode + "/" + sha256 + "." + ext
}

func canonicalMime(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if index := strings.IndexByte(value, ';'); index >= 0 {
		value = strings.TrimSpace(value[:index])
	}
	return value
}

func sameMime(a, b string) bool {
	return canonicalMime(a) == canonicalMime(b)
}

func validQuestionCode(value string) bool {
	if value == "" || len(value) > 120 {
		return false
	}
	for _, ch := range value {
		if (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') ||
			ch == '-' || ch == '_' || ch == '.' {
			continue
		}
		return false
	}
	return true
}

func validSHA256(value string) bool {
	if len(value) != 64 {
		return false
	}
	for _, ch := range value {
		if (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') {
			continue
		}
		return false
	}
	return true
}
