package application

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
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
	// RefreshPending extends a pending reservation. transferOwnership moves
	// created_by to the actor and is only honoured by the repository while the
	// previous window is expired; adminOverride lets an admin resume another
	// staff member's unexpired reservation without taking ownership.
	RefreshPending(ctx context.Context, actorUserID, assetID string, expiresAt time.Time, transferOwnership, adminOverride bool) (media.Asset, error)
	Get(ctx context.Context, assetID string) (media.Asset, error)
	// Activate re-checks ownership (or adminOverride) and the unexpired
	// upload window in the UPDATE itself, so a reservation that changed
	// hands or lapsed while bytes were being verified cannot activate.
	Activate(ctx context.Context, actorUserID, assetID string, adminOverride bool, info media.ObjectInfo) (media.Asset, error)
}

type Provider interface {
	Available() bool
	PresignPut(objectKey, mimeType, sha256 string, expires time.Duration) (media.UploadTarget, error)
	Head(ctx context.Context, objectKey string) (media.ObjectInfo, error)
	PublicURL(objectKey string) string
}

// quarantineProvider is the capability a storage provider must offer before
// any direct upload is authorised. Bytes land in a private quarantine
// namespace, are streamed back and verified by the server into a unique
// server-only staged key (the quarantine key stays client-writable for the
// whole presigned window, so it is never the promotion source), and only the
// staged copy is promoted server-side to the final key. A provider without
// this capability (for example the legacy Cloudinary adapter) fails closed:
// presigning a client PUT straight to a public/active key is never offered
// again, and no presign exists for staged keys at all.
type quarantineProvider interface {
	PresignQuarantinePut(objectKey, mimeType, sha256 string, sizeBytes int64, expires time.Duration) (media.UploadTarget, error)
	OpenQuarantineObject(ctx context.Context, objectKey string) (io.ReadCloser, media.ObjectInfo, error)
	BeginStagedObject(ctx context.Context, stagedKey, mimeType, sha256 string, sizeBytes int64) (media.StagedObjectWriter, error)
	PromoteStagedObject(ctx context.Context, stagedKey, finalKey, mimeType, sha256 string) error
	DeleteQuarantineObject(ctx context.Context, objectKey string) error
	DeleteStagedObject(ctx context.Context, objectKey string) error
}

func (s *Service) quarantine() (quarantineProvider, bool) {
	provider, ok := s.provider.(quarantineProvider)
	return provider, ok
}

type getPresigner interface {
	PresignGet(objectKey string, expires time.Duration) (string, error)
}

type Service struct {
	repo       Repository
	provider   Provider
	maxUpload  int64
	presignTTL time.Duration
	// draftUploadLane bounds concurrent draft-figure uploads to one. Each
	// upload holds the full compressed bytes (up to 15MiB) and fully decodes
	// the WebP to prove validity (up to 16M pixels, ~64MiB decoded), so
	// unbounded admin concurrency could multiply that transient peak and
	// starve the student journey sharing the process. One lane keeps the
	// peak at a single decode; uploads queue on their request context.
	draftUploadLane chan struct{}
}

func NewService(repo Repository, provider Provider, maxUpload int64, presignTTL time.Duration) *Service {
	return &Service{repo: repo, provider: provider, maxUpload: maxUpload, presignTTL: presignTTL, draftUploadLane: make(chan struct{}, 1)}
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
	if input.Kind == media.UploadQuestionDraftFigure {
		return PresignResult{}, ErrInvalidInput // private figures never get a client storage capability
	}
	if s.provider == nil || !s.provider.Available() {
		return PresignResult{}, media.ErrUnavailable
	}
	normalized, ext, err := s.normalizePresign(input)
	if err != nil {
		return PresignResult{}, err
	}

	expectedKey := objectKey(normalized.Kind, normalized.QuestionCode, normalized.SHA256, ext)
	existing, err := s.repo.FindLiveBySHA(ctx, normalized.SHA256)
	if err == nil {
		return s.presignExisting(ctx, actor, existing, normalized, expectedKey)
	}
	if !errors.Is(err, media.ErrNotFound) {
		return PresignResult{}, err
	}

	quarantine, ok := s.quarantine()
	if !ok {
		return PresignResult{}, media.ErrUnavailable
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
	target, err := quarantine.PresignQuarantinePut(media.QuarantineKeyFor(asset.ObjectKey), asset.MimeType, asset.SHA256, asset.SizeBytes, s.presignTTL)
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
	// An unexpired pending reservation belongs to its creator (admins may
	// resume it). Once the signed window lapses the reservation is dead: the
	// next staff member asking for the same hash takes it over and ownership
	// moves, so a poisoned/abandoned reservation cannot block the hash (or
	// be completed by its original creator) forever. Quarantine bytes are
	// re-uploaded and verified before promotion either way.
	expired := asset.UploadExpiresAt == nil || !time.Now().UTC().Before(asset.UploadExpiresAt.UTC())
	owner := asset.CreatedBy == actor.ID
	admin := actor.HasRole(identity.RoleAdmin)
	if !owner && !admin && !expired {
		return PresignResult{}, ErrForbidden
	}
	quarantine, ok := s.quarantine()
	if !ok {
		return PresignResult{}, media.ErrUnavailable
	}
	expiresAt := time.Now().UTC().Add(s.presignTTL)
	refreshed, err := s.repo.RefreshPending(ctx, actor.ID, asset.ID, expiresAt, !owner && expired, !owner && admin && !expired)
	if errors.Is(err, media.ErrNotFound) {
		// Lost a takeover/refresh race or the reservation left pending state.
		return PresignResult{}, media.ErrConflict
	}
	if err != nil {
		return PresignResult{}, err
	}
	target, err := quarantine.PresignQuarantinePut(media.QuarantineKeyFor(refreshed.ObjectKey), refreshed.MimeType, refreshed.SHA256, refreshed.SizeBytes, s.presignTTL)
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
	// Completion is a staff operation (the same roles that may presign).
	// Check the role before reading or returning anything: the idempotent
	// active-asset path below must not hand asset data to a student, parent
	// or other non-staff caller who merely knows an asset ID.
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return media.Asset{}, ErrForbidden
	}
	asset, err := s.repo.Get(ctx, assetID)
	if err != nil {
		return media.Asset{}, err
	}
	if media.IsDraftFigureKey(asset.ObjectKey) {
		return media.Asset{}, ErrForbidden // verification uses the byte-upload route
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
	quarantine, ok := s.quarantine()
	if !ok {
		return media.Asset{}, media.ErrUnavailable
	}
	// Verify the actual quarantined bytes (streamed SHA-256, size, magic and
	// image dimensions) while writing that exact stream to a unique staged
	// key no client capability exists for. Provider metadata such as a
	// claimed hash header is uploader-supplied and never trusted, and the
	// quarantine key is never the promotion source: its presigned PUT stays
	// reusable until expiry, so its bytes could be swapped after
	// verification (TOCTOU). Only the staged copy is promoted.
	stagedKey, err := newStagedKey(asset.ObjectKey)
	if err != nil {
		return media.Asset{}, media.ErrUnavailable
	}
	info, err := verifyAndStageQuarantinedObject(ctx, quarantine, asset, stagedKey)
	if err != nil {
		return media.Asset{}, err
	}
	if err := quarantine.PromoteStagedObject(ctx, stagedKey, asset.ObjectKey, asset.MimeType, asset.SHA256); err != nil {
		_ = quarantine.DeleteStagedObject(ctx, stagedKey)
		if errors.Is(err, media.ErrNotFound) {
			return media.Asset{}, media.ErrConflict
		}
		return media.Asset{}, err
	}
	activated, err := s.repo.Activate(ctx, actor.ID, asset.ID, actor.HasRole(identity.RoleAdmin), info)
	if err != nil {
		_ = quarantine.DeleteStagedObject(ctx, stagedKey)
		if errors.Is(err, media.ErrNotFound) {
			// The guarded UPDATE matched nothing: ownership moved, the
			// window lapsed during verification, or the row left pending.
			return media.Asset{}, media.ErrConflict
		}
		return media.Asset{}, err
	}
	// Best-effort cleanup: the asset is active and the final object is the
	// verified staged copy; leftover quarantine/staged objects are private,
	// unreferenced and left for bucket lifecycle expiry rather than failing
	// completion.
	_ = quarantine.DeleteQuarantineObject(ctx, media.QuarantineKeyFor(asset.ObjectKey))
	_ = quarantine.DeleteStagedObject(ctx, stagedKey)
	return activated, nil
}

// newStagedKey mints an unguessable staged key for one completion attempt,
// so concurrent completions never share (or overwrite) a staged object.
func newStagedKey(finalKey string) (string, error) {
	token := make([]byte, 16)
	if _, err := rand.Read(token); err != nil {
		return "", err
	}
	return media.StagedKeyFor(finalKey, hex.EncodeToString(token)), nil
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

	if err := s.authorizeInitialFigure(ctx, actor, asset); err != nil {
		return media.Asset{}, err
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
	if asset.Status != media.StatusActive || media.IsDraftFigureKey(asset.ObjectKey) || media.IsQuarantineKey(asset.ObjectKey) || media.IsStagedKey(asset.ObjectKey) {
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
