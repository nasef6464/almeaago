package application

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"strings"
	"testing"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

// lyingSizeStub reports the declared size in metadata while streaming more
// bytes, proving completion trusts the stream, not the HEAD-style info.
type lyingSizeStub struct {
	*quarantineStub
	stream []byte
}

func (l *lyingSizeStub) OpenQuarantineObject(_ context.Context, key string) (io.ReadCloser, media.ObjectInfo, error) {
	return io.NopCloser(bytes.NewReader(l.stream)), media.ObjectInfo{
		Exists: true, SizeBytes: int64(len(l.objects[key])), MimeType: l.mimes[key], SHA256: l.headSHA,
	}, nil
}

type failingPromoteStub struct {
	*quarantineStub
}

func (f *failingPromoteStub) PromoteStagedObject(context.Context, string, string, string, string) error {
	return media.ErrUnavailable
}

type failingDeleteStub struct {
	*quarantineStub
}

func (f *failingDeleteStub) DeleteQuarantineObject(context.Context, string) error {
	return media.ErrUnavailable
}

func (f *failingDeleteStub) DeleteStagedObject(context.Context, string) error {
	return media.ErrUnavailable
}

func TestCompleteRejectsStreamLongerThanDeclaredDespiteMetadata(t *testing.T) {
	data := testPNG(t)
	sha := shaOf(data)
	key := "questions/v2/Q-1/" + sha + ".png"
	repo := &repoStub{asset: pendingAsset(key, "image/png", int64(len(data)), sha)}
	base := newQuarantineStub()
	base.headSHA = sha
	base.objects[media.QuarantineKeyFor(key)] = data
	base.mimes[media.QuarantineKeyFor(key)] = "image/png"
	provider := &lyingSizeStub{quarantineStub: base, stream: append(append([]byte{}, data...), 0x00)}
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)
	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
	if !errors.Is(err, media.ErrConflict) || repo.activated || base.promotedTo != "" {
		t.Fatalf("overlong stream must not activate: err=%v activated=%v promoted=%q", err, repo.activated, base.promotedTo)
	}
}

func TestCompleteRejectsOversizedImageDimensions(t *testing.T) {
	// A PNG header claiming dimensions beyond the pixel limit must be
	// rejected from DecodeConfig alone, without decoding pixels. Patch a
	// real PNG's IHDR width/height and fix its CRC via re-encoding a wide
	// image is expensive; instead craft the header bytes directly and give
	// the object the matching hash of those exact bytes.
	data := testPNG(t)
	// IHDR width/height live at bytes 16..24 of a PNG.
	binary := append([]byte{}, data...)
	binary[16], binary[17], binary[18], binary[19] = 0x00, 0x01, 0x86, 0xa0 // 100000
	binary[20], binary[21], binary[22], binary[23] = 0x00, 0x01, 0x86, 0xa0
	sha := shaOf(binary)
	key := "questions/v2/Q-1/" + sha + ".png"
	repo := &repoStub{asset: pendingAsset(key, "image/png", int64(len(binary)), sha)}
	provider := newQuarantineStub()
	provider.headSHA = sha
	provider.objects[media.QuarantineKeyFor(key)] = binary
	provider.mimes[media.QuarantineKeyFor(key)] = "image/png"
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)
	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
	if !errors.Is(err, media.ErrConflict) || repo.activated {
		t.Fatalf("oversized image dimensions must not activate: err=%v activated=%v", err, repo.activated)
	}
}

func TestCompleteAcceptsJPEGAndRejectsMismatchedImageFormat(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 3, 2))
	img.Set(0, 0, color.RGBA{G: 255, A: 255})
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, nil); err != nil {
		t.Fatal(err)
	}
	data := buf.Bytes()
	sha := shaOf(data)
	key := "questions/v2/Q-1/" + sha + ".jpg"
	repo := &repoStub{asset: pendingAsset(key, "image/jpeg", int64(len(data)), sha)}
	provider := newQuarantineStub()
	provider.headSHA = sha
	provider.objects[media.QuarantineKeyFor(key)] = data
	provider.mimes[media.QuarantineKeyFor(key)] = "image/jpeg"
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)
	if _, err := service.Complete(context.Background(), mediaAdmin(), "asset-1"); err != nil {
		t.Fatalf("valid jpeg must complete: %v", err)
	}

	// Same bytes declared as PNG: magic bytes reject before promotion.
	repo2 := &repoStub{asset: pendingAsset("questions/v2/Q-1/"+sha+".png", "image/png", int64(len(data)), sha)}
	provider2 := newQuarantineStub()
	provider2.headSHA = sha
	provider2.objects[media.QuarantineKeyFor("questions/v2/Q-1/"+sha+".png")] = data
	provider2.mimes[media.QuarantineKeyFor("questions/v2/Q-1/"+sha+".png")] = "image/png"
	service2 := NewService(repo2, provider2, 1024*1024, 15*time.Minute)
	if _, err := service2.Complete(context.Background(), mediaAdmin(), "asset-1"); !errors.Is(err, media.ErrConflict) || repo2.activated {
		t.Fatalf("jpeg bytes declared png must not activate: err=%v activated=%v", err, repo2.activated)
	}
}

func TestCompletePromoteFailureDoesNotActivateAndDeleteFailureStillActivates(t *testing.T) {
	data := testPNG(t)
	sha := shaOf(data)
	key := "questions/v2/Q-1/" + sha + ".png"

	repo := &repoStub{asset: pendingAsset(key, "image/png", int64(len(data)), sha)}
	base := newQuarantineStub()
	base.headSHA = sha
	base.objects[media.QuarantineKeyFor(key)] = data
	base.mimes[media.QuarantineKeyFor(key)] = "image/png"
	service := NewService(repo, &failingPromoteStub{base}, 1024*1024, 15*time.Minute)
	if _, err := service.Complete(context.Background(), mediaAdmin(), "asset-1"); !errors.Is(err, media.ErrUnavailable) || repo.activated {
		t.Fatalf("promote failure must not activate: err=%v activated=%v", err, repo.activated)
	}

	repo2 := &repoStub{asset: pendingAsset(key, "image/png", int64(len(data)), sha)}
	base2 := newQuarantineStub()
	base2.headSHA = sha
	base2.objects[media.QuarantineKeyFor(key)] = data
	base2.mimes[media.QuarantineKeyFor(key)] = "image/png"
	service2 := NewService(repo2, &failingDeleteStub{base2}, 1024*1024, 15*time.Minute)
	asset, err := service2.Complete(context.Background(), mediaAdmin(), "asset-1")
	if err != nil || !repo2.activated || asset.Status != media.StatusActive {
		t.Fatalf("quarantine cleanup failure must not fail completion: err=%v asset=%+v", err, asset)
	}
}

func TestPresignAdminResumesUnexpiredPendingWithoutTakeover(t *testing.T) {
	hash := strings.Repeat("e", 64)
	key := "questions/v2/Q-1/" + hash + ".png"
	expires := time.Now().UTC().Add(5 * time.Minute)
	repo := &repoStub{live: media.Asset{
		ID: "asset-1", ObjectKey: key, PublicURL: "https://cdn.example/" + key,
		Status: media.StatusPendingUpload, CreatedBy: "teacher-owner",
		MimeType: "image/png", SizeBytes: 100, SHA256: hash, UploadExpiresAt: &expires,
	}}
	provider := newQuarantineStub()
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)
	result, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-1", SHA256: hash, MimeType: "image/png", SizeBytes: 100,
	})
	if err != nil {
		t.Fatalf("admin resume must succeed: %v", err)
	}
	if result.Asset.CreatedBy != "teacher-owner" {
		t.Fatalf("admin resume must not take ownership: %+v", result.Asset)
	}
	if !media.IsQuarantineKey(provider.presignedKey) {
		t.Fatalf("admin resume upload must target quarantine, got %q", provider.presignedKey)
	}
}
