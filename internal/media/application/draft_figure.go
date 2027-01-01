package application

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"image/png"
	"io"
	"regexp"
	"strings"

	"golang.org/x/image/webp"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

var draftFigureUUID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

const MaxSceneBytes = 4_000_000

type sceneShape struct {
	Mode                  string
	X1, Y1, X2, Y2, Width float64
	Color                 string
}
type sceneLabel struct {
	ID, Kind, Source, Color, Direction, NumericStyle string
	X, Y, Size                                       float64
	TextStyle                                        *struct{ Bold, Italic, Underline bool }
}
type editableScene struct {
	Version, Width, Height int
	BasePNG                *string
	Labels                 []sceneLabel
	Shapes                 []sceneShape
}

var sceneColor = regexp.MustCompile("^#[a-fA-F0-9]{6}$")
var sceneID = regexp.MustCompile("^[a-zA-Z0-9_-]{1,64}$")

func validScene(data []byte) bool {
	if len(data) > MaxSceneBytes {
		return false
	}
	var s editableScene
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if dec.Decode(&s) != nil || dec.Decode(new(any)) != io.EOF || s.Version != 2 || s.Width != 720 || s.Height != 360 || s.BasePNG == nil || s.Labels == nil || s.Shapes == nil || len(s.Shapes) > 500 || len(s.Labels) > 24 {
		return false
	}
	if *s.BasePNG != "" {
		encoded, ok := strings.CutPrefix(*s.BasePNG, "data:image/png;base64,")
		if !ok {
			return false
		}
		raw, err := base64.StdEncoding.DecodeString(encoded)
		if err != nil {
			return false
		}
		config, err := png.DecodeConfig(bytes.NewReader(raw))
		if err != nil || config.Width != 720 || config.Height != 360 {
			return false
		}
	}
	point := func(x, y float64) bool { return x >= 0 && x <= 720 && y >= 0 && y <= 360 }
	for _, v := range s.Shapes {
		switch v.Mode {
		case "line", "arrow", "axes", "triangle", "rectangle", "circle", "angle", "resistor", "hexagon":
		default:
			return false
		}
		if !point(v.X1, v.Y1) || !point(v.X2, v.Y2) || v.Width < 1 || v.Width > 24 || !sceneColor.MatchString(v.Color) {
			return false
		}
	}
	ids := map[string]bool{}
	for _, v := range s.Labels {
		if ids[v.ID] || !sceneID.MatchString(v.ID) || !point(v.X, v.Y) || !sceneColor.MatchString(v.Color) || v.Size < 12 || v.Size > 56 || strings.TrimSpace(v.Source) == "" || len([]rune(v.Source)) > 512 {
			return false
		}
		if (v.Kind != "text" && v.Kind != "math") || (v.Direction != "rtl" && v.Direction != "ltr") || (v.Kind == "math" && v.TextStyle != nil) {
			return false
		}
		switch v.NumericStyle {
		case "context", "preserve", "arabic-indic", "western":
		default:
			return false
		}
		ids[v.ID] = true
	}
	return true
}

func (s *Service) FigureSource(ctx context.Context, actor identity.User, id string, data []byte) ([]byte, error) {
	admin := actor.HasRole(identity.RoleAdmin)
	if actor.ID == "" || (!admin && !actor.HasRole(identity.RoleTeacher)) {
		return nil, ErrForbidden
	}
	if !draftFigureUUID.MatchString(id) {
		return nil, ErrInvalidInput
	}
	asset, err := s.Get(ctx, actor, id)
	if err != nil {
		return nil, err
	}
	if asset.Status != media.StatusActive || asset.VerifiedAt == nil || (!admin && asset.CreatedBy != actor.ID) ||
		(!media.IsDraftFigureKey(asset.ObjectKey) && !strings.HasPrefix(asset.ObjectKey, "questions/v2/")) || !strings.HasPrefix(asset.MimeType, "image/") {
		return nil, media.ErrNotFound
	}
	if data != nil && !validScene(data) {
		return nil, ErrInvalidInput
	}
	repo, ok := s.repo.(interface {
		FigureSource(context.Context, string, []byte) ([]byte, error)
	})
	if !ok {
		return nil, media.ErrUnavailable
	}
	return repo.FigureSource(ctx, id, data)
}

const (
	maxDraftFigurePixels = 16_000_000
	maxDraftFigureBytes  = 15 * 1024 * 1024
)

type draftFigureStorage interface {
	PutDraftFigureOnce(context.Context, string, []byte) error
	ReadDraftFigure(context.Context, string, int64) ([]byte, error)
}

// draftFigureVerifier is the streaming read-back check: providers that
// implement it hash the stored object through a small buffer instead of
// loading a second full copy next to the uploaded bytes.
type draftFigureVerifier interface {
	VerifyDraftFigure(ctx context.Context, key, sha256 string, sizeBytes int64) error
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
	// One heavy upload at a time (see draftUploadLane). Acquire before
	// reading the body so queued uploads hold no bytes in memory.
	if s.draftUploadLane != nil {
		select {
		case s.draftUploadLane <- struct{}{}:
			defer func() { <-s.draftUploadLane }()
		case <-ctx.Done():
			return media.Asset{}, ctx.Err()
		}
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
	if verifier, ok := s.provider.(draftFigureVerifier); ok {
		if err := verifier.VerifyDraftFigure(ctx, key, claimedSHA, int64(len(data))); err != nil {
			return media.Asset{}, err
		}
	} else {
		stored, err := store.ReadDraftFigure(ctx, key, int64(len(data)))
		if err != nil {
			return media.Asset{}, err
		}
		if !bytes.Equal(stored, data) || draftSHA(stored) != claimedSHA {
			return media.Asset{}, media.ErrConflict
		}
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
