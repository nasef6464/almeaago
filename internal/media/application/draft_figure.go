package application

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"io"
	"regexp"
	"strings"

	"golang.org/x/image/webp"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

var draftFigureUUID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

const (
	maxDraftFigurePixels = 16_000_000
	maxDraftFigureBytes  = 15 * 1024 * 1024
)

type draftFigureStorage interface {
	PutDraftFigureOnce(context.Context, string, []byte) error
	ReadDraftFigure(context.Context, string, int64) ([]byte, error)
}

type draftFigureStorageResolver interface {
	ResolveDraftFigureStorageKey(context.Context, media.Asset) (string, error)
}

type draftFigureRepository interface {
	CheckDraftFigureTarget(context.Context, string, int) error
	RegisterDraftFigure(context.Context, string, string, int, media.ReserveRequest) (media.Asset, error)
}

func validDraftWebP(data []byte) bool {
	if len(data) < 20 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" || uint64(binary.LittleEndian.Uint32(data[4:8]))+8 != uint64(len(data)) {
		return false
	}
	cfg, err := webp.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || int64(cfg.Width)*int64(cfg.Height) > maxDraftFigurePixels {
		return false
	}
	_, err = webp.Decode(bytes.NewReader(data))
	return err == nil
}

func draftSHA(data []byte) string {
	digest := sha256.Sum256(data)
	return hex.EncodeToString(digest[:])
}

// UploadDraftFigure receives the real bytes from an admin, writes a private
// object once, and verifies the stored bytes before registering it. Unattached
// objects have no application URL and cannot be fetched through this API.
func (s *Service) UploadDraftFigure(ctx context.Context, actor identity.User, qid string, revision int, claimedSHA string, body io.Reader) (media.Asset, error) {
	if actor.ID == "" || !actor.HasRole(identity.RoleAdmin) {
		return media.Asset{}, ErrForbidden
	}
	if !draftFigureUUID.MatchString(qid) || revision < 1 || revision > 2_147_483_647 || !validSHA256(claimedSHA) || s.maxUpload < 1 {
		return media.Asset{}, ErrInvalidInput
	}
	store, hasStore := s.provider.(draftFigureStorage)
	repo, hasRepo := s.repo.(draftFigureRepository)
	if !hasStore || !hasRepo || !s.provider.Available() {
		return media.Asset{}, media.ErrUnavailable
	}
	if revision == 1 {
		initial, ok := s.repo.(interface {
			CheckCreationFigureTarget(context.Context, string, string) error
		})
		if !ok {
			return media.Asset{}, media.ErrUnavailable
		}
		if err := initial.CheckCreationFigureTarget(ctx, actor.ID, qid); err != nil {
			return media.Asset{}, err
		}
	} else if err := repo.CheckDraftFigureTarget(ctx, qid, revision); err != nil {
		return media.Asset{}, err
	}
	uploadLimit := min(s.maxUpload, maxDraftFigureBytes)
	data, err := io.ReadAll(io.LimitReader(body, uploadLimit+1))
	if err != nil || int64(len(data)) > uploadLimit || draftSHA(data) != claimedSHA || !validDraftWebP(data) {
		return media.Asset{}, ErrInvalidInput
	}
	key := media.DraftFigureScope(qid, revision) + claimedSHA + ".webp"
	if s.provider.PublicURL(key) != "" {
		return media.Asset{}, media.ErrUnavailable
	}
	if err := store.PutDraftFigureOnce(ctx, key, data); err != nil && !errors.Is(err, media.ErrConflict) {
		return media.Asset{}, err
	}
	// 412 means this locked key already exists, not that the bytes matched.
	stored, err := store.ReadDraftFigure(ctx, key, int64(len(data)))
	if err != nil {
		return media.Asset{}, err
	}
	if !bytes.Equal(stored, data) || draftSHA(stored) != claimedSHA {
		return media.Asset{}, media.ErrConflict
	}
	return repo.RegisterDraftFigure(ctx, actor.ID, qid, revision, media.ReserveRequest{
		ObjectKey: key, MimeType: "image/webp", SizeBytes: int64(len(data)), SHA256: claimedSHA,
	})
}

// DraftFigure returns bytes from private storage, never a portable redirect.
// Until approval of the bound revision, only the active admin session can read.
func (s *Service) DraftFigure(ctx context.Context, actor identity.User, id string) ([]byte, error) {
	if !draftFigureUUID.MatchString(id) {
		return nil, media.ErrNotFound
	}
	asset, err := s.repo.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	if asset.Status != media.StatusActive || asset.VerifiedAt == nil || !media.IsDraftFigureKey(asset.ObjectKey) ||
		!(media.IsReleasedDraftFigure(asset) || (actor.ID != "" && actor.HasRole(identity.RoleAdmin))) {
		return nil, media.ErrNotFound
	}
	if err := s.authorizeInitialFigure(ctx, actor, asset); err != nil {
		return nil, err
	}
	provider, ok := s.provider.(draftFigureStorage)
	if !ok || asset.SizeBytes < 1 || asset.SizeBytes > maxDraftFigureBytes {
		return nil, media.ErrUnavailable
	}
	resolver, ok := s.repo.(draftFigureStorageResolver)
	if !ok {
		return nil, media.ErrUnavailable
	}
	key, err := resolver.ResolveDraftFigureStorageKey(ctx, asset)
	if err != nil {
		return nil, media.ErrUnavailable
	}
	data, err := provider.ReadDraftFigure(ctx, key, asset.SizeBytes)
	if err != nil || int64(len(data)) != asset.SizeBytes || draftSHA(data) != asset.SHA256 {
		return nil, media.ErrUnavailable
	}
	return data, nil
}

// Reserve-scoped version-one bytes are visible only to their actor until the
// actual question is created and references them. Afterwards ordinary admin
// review applies, and eventual official approval releases the bytes.
func (s *Service) authorizeInitialFigure(ctx context.Context, actor identity.User, asset media.Asset) error {
	if !media.IsDraftFigureKey(asset.ObjectKey) || media.IsReleasedDraftFigure(asset) {
		return nil
	}
	parts := strings.Split(strings.TrimPrefix(asset.ObjectKey, media.DraftFigurePrefix), "/")
	if len(parts) != 3 || parts[1] != "1" {
		return nil
	}
	if !actor.HasRole(identity.RoleAdmin) {
		return media.ErrNotFound
	}
	repo, ok := s.repo.(interface {
		CheckInitialFigureRead(context.Context, string, string, string) error
	})
	if !ok {
		return media.ErrNotFound
	}
	return repo.CheckInitialFigureRead(ctx, actor.ID, parts[0], asset.ID)
}
