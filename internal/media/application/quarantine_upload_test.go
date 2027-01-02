package application

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

// quarantineStub models a storage provider that can keep direct uploads in a
// private quarantine namespace, stream them back for verification, and promote
// them server-side only after verification.
type quarantineStub struct {
	objects       map[string][]byte
	mimes         map[string]string
	headSHA       string // uploader-claimed metadata hash returned by Head
	presignedKey  string
	presignedSize int64
	promotedFrom  string
	promotedTo    string
	deleted       string
	deletedKeys   []string
	stagedKey     string
	// onStagedCommit runs after verification has streamed into the staged
	// object but before promotion copies it — the TOCTOU window in which a
	// reused presigned PUT could swap the quarantine bytes.
	onStagedCommit func()
	// wrapQuarantineReader lets a test swap quarantine bytes mid-stream.
	wrapQuarantineReader func(io.Reader) io.Reader
}

func newQuarantineStub() *quarantineStub {
	return &quarantineStub{objects: map[string][]byte{}, mimes: map[string]string{}}
}

func (q *quarantineStub) Available() bool { return true }

func (q *quarantineStub) PresignPut(key, mimeType, sha string, expires time.Duration) (media.UploadTarget, error) {
	q.presignedKey = key
	return media.UploadTarget{URL: "https://upload.example/" + key, ExpiresAt: time.Now().Add(expires)}, nil
}

func (q *quarantineStub) Head(_ context.Context, key string) (media.ObjectInfo, error) {
	data, ok := q.objects[key]
	if !ok {
		return media.ObjectInfo{Exists: false}, nil
	}
	return media.ObjectInfo{Exists: true, SizeBytes: int64(len(data)), MimeType: q.mimes[key], SHA256: q.headSHA}, nil
}

func (q *quarantineStub) PublicURL(key string) string {
	if media.IsPrivateObjectKey(key) {
		return ""
	}
	return "https://cdn.example/" + key
}

func (q *quarantineStub) PresignQuarantinePut(key, mimeType, sha string, sizeBytes int64, expires time.Duration) (media.UploadTarget, error) {
	q.presignedKey = key
	q.presignedSize = sizeBytes
	return media.UploadTarget{URL: "https://upload.example/" + key, ExpiresAt: time.Now().Add(expires)}, nil
}

func (q *quarantineStub) OpenQuarantineObject(_ context.Context, key string) (io.ReadCloser, media.ObjectInfo, error) {
	data, ok := q.objects[key]
	if !ok {
		return nil, media.ObjectInfo{}, media.ErrNotFound
	}
	var reader io.Reader = bytes.NewReader(data)
	if q.wrapQuarantineReader != nil {
		reader = q.wrapQuarantineReader(reader)
	}
	return io.NopCloser(reader), media.ObjectInfo{
		Exists: true, SizeBytes: int64(len(data)), MimeType: q.mimes[key], SHA256: q.headSHA,
	}, nil
}

type stagedStubWriter struct {
	stub    *quarantineStub
	key     string
	mime    string
	buf     bytes.Buffer
	aborted bool
}

func (w *stagedStubWriter) Write(p []byte) (int, error) { return w.buf.Write(p) }

func (w *stagedStubWriter) Commit() error {
	if w.aborted {
		return media.ErrUnavailable
	}
	w.stub.objects[w.key] = append([]byte{}, w.buf.Bytes()...)
	w.stub.mimes[w.key] = w.mime
	if w.stub.onStagedCommit != nil {
		w.stub.onStagedCommit()
	}
	return nil
}

func (w *stagedStubWriter) Abort() error {
	w.aborted = true
	w.buf.Reset()
	return nil
}

func (q *quarantineStub) BeginStagedObject(_ context.Context, stagedKey, mimeType, _ string, _ int64) (media.StagedObjectWriter, error) {
	if !media.IsStagedKey(stagedKey) {
		return nil, media.ErrUnavailable
	}
	q.stagedKey = stagedKey
	return &stagedStubWriter{stub: q, key: stagedKey, mime: mimeType}, nil
}

func (q *quarantineStub) PromoteStagedObject(_ context.Context, stagedKey, finalKey, mimeType, sha string) error {
	if !media.IsStagedKey(stagedKey) {
		return media.ErrUnavailable
	}
	data, ok := q.objects[stagedKey]
	if !ok {
		return media.ErrNotFound
	}
	q.objects[finalKey] = data
	q.mimes[finalKey] = mimeType
	q.promotedFrom = stagedKey
	q.promotedTo = finalKey
	return nil
}

func (q *quarantineStub) DeleteQuarantineObject(_ context.Context, key string) error {
	delete(q.objects, key)
	q.deleted = key
	q.deletedKeys = append(q.deletedKeys, key)
	return nil
}

func (q *quarantineStub) DeleteStagedObject(_ context.Context, key string) error {
	delete(q.objects, key)
	q.deleted = key
	q.deletedKeys = append(q.deletedKeys, key)
	return nil
}

func testPNG(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{R: 255, A: 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func shaOf(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func pendingAsset(key, mime string, size int64, sha string) media.Asset {
	expires := time.Now().UTC().Add(5 * time.Minute)
	return media.Asset{
		ID: "asset-1", ObjectKey: key, PublicURL: "https://cdn.example/" + key,
		MimeType: mime, SizeBytes: size, SHA256: sha,
		Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID, UploadExpiresAt: &expires,
	}
}

func TestPresignTargetsPrivateQuarantineNotPublicFinalKey(t *testing.T) {
	repo := &repoStub{}
	provider := newQuarantineStub()
	service := NewService(repo, provider, 10*1024*1024, 15*time.Minute)
	hash := strings.Repeat("a", 64)

	result, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-001",
		SHA256: hash, MimeType: "image/png", SizeBytes: 12345,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	finalKey := "questions/v2/Q-001/" + hash + ".png"
	if repo.reserved.ObjectKey != finalKey {
		t.Fatalf("asset must keep final key, got %q", repo.reserved.ObjectKey)
	}
	if provider.presignedKey == finalKey || !media.IsQuarantineKey(provider.presignedKey) {
		t.Fatalf("upload target must be a quarantine key, got %q", provider.presignedKey)
	}
	if !media.IsPrivateObjectKey(provider.presignedKey) {
		t.Fatalf("quarantine key must route to private storage: %q", provider.presignedKey)
	}
	if provider.presignedSize != 12345 {
		t.Fatalf("presign must bind declared size, got %d", provider.presignedSize)
	}
	if result.Target == nil || strings.Contains(result.Target.URL, "cdn.example") {
		t.Fatalf("upload target must not be the public URL: %+v", result.Target)
	}
}

func TestCompleteRejectsGarbageBytesDespiteClaimedHashMetadata(t *testing.T) {
	legit := testPNG(t)
	legitSHA := shaOf(legit)
	garbage := bytes.Repeat([]byte("x"), len(legit)) // same size, claimed hash header lies
	key := "questions/v2/Q-1/" + legitSHA + ".png"
	repo := &repoStub{asset: pendingAsset(key, "image/png", int64(len(legit)), legitSHA)}
	provider := newQuarantineStub()
	provider.headSHA = legitSHA
	provider.objects[media.QuarantineKeyFor(key)] = garbage
	provider.mimes[media.QuarantineKeyFor(key)] = "image/png"
	// Even if the object also sits at the final key, metadata must not activate it.
	provider.objects[key] = garbage
	provider.mimes[key] = "image/png"
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)

	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
	if !errors.Is(err, media.ErrConflict) {
		t.Fatalf("garbage bytes with claimed hash must conflict, got %v", err)
	}
	if repo.activated || provider.promotedTo != "" {
		t.Fatalf("poisoned object must not activate/promote: activated=%v promotedTo=%q", repo.activated, provider.promotedTo)
	}
	if !bytes.Equal(provider.objects[key], garbage) {
		t.Fatal("failed verification must not touch the final key")
	}
	if provider.stagedKey == "" {
		t.Fatal("verification must stage through a server-only key")
	}
	if _, ok := provider.objects[provider.stagedKey]; ok {
		t.Fatal("failed verification must delete the staged object")
	}
}

func TestCompleteRejectsNonImageBytesEvenWhenHashMatches(t *testing.T) {
	garbage := []byte("this is not a png at all, just text bytes")
	sha := shaOf(garbage)
	key := "questions/v2/Q-1/" + sha + ".png"
	repo := &repoStub{asset: pendingAsset(key, "image/png", int64(len(garbage)), sha)}
	provider := newQuarantineStub()
	provider.headSHA = sha
	provider.objects[media.QuarantineKeyFor(key)] = garbage
	provider.mimes[media.QuarantineKeyFor(key)] = "image/png"
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)

	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
	if !errors.Is(err, media.ErrConflict) || repo.activated || provider.promotedTo != "" {
		t.Fatalf("magic-byte mismatch must not activate: err=%v activated=%v promoted=%q", err, repo.activated, provider.promotedTo)
	}
}

func TestCompleteVerifiesBytesPromotesThenActivates(t *testing.T) {
	data := testPNG(t)
	sha := shaOf(data)
	key := "questions/v2/Q-1/" + sha + ".png"
	repo := &repoStub{asset: pendingAsset(key, "image/png", int64(len(data)), sha)}
	provider := newQuarantineStub()
	provider.headSHA = sha
	provider.objects[media.QuarantineKeyFor(key)] = data
	provider.mimes[media.QuarantineKeyFor(key)] = "image/png"
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)

	asset, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
	if err != nil {
		t.Fatalf("verified upload must complete: %v", err)
	}
	if !repo.activated || asset.Status != media.StatusActive {
		t.Fatalf("expected active asset: %+v", asset)
	}
	if !media.IsStagedKey(provider.promotedFrom) || provider.promotedFrom == media.QuarantineKeyFor(key) || provider.promotedTo != key {
		t.Fatalf("promotion must be staged->final, never quarantine->final, got %q -> %q", provider.promotedFrom, provider.promotedTo)
	}
	if !bytes.Equal(provider.objects[key], data) {
		t.Fatal("final object must hold the verified bytes")
	}
	if _, ok := provider.objects[media.QuarantineKeyFor(key)]; ok {
		t.Fatal("quarantine object must be cleaned up")
	}
	if _, ok := provider.objects[provider.stagedKey]; ok {
		t.Fatal("staged object must be cleaned up")
	}
}

func TestCompleteRejectsStreamLargerThanDeclaredSize(t *testing.T) {
	data := testPNG(t)
	sha := shaOf(data)
	key := "questions/v2/Q-1/" + sha + ".png"
	repo := &repoStub{asset: pendingAsset(key, "image/png", int64(len(data)), sha)}
	provider := newQuarantineStub()
	provider.headSHA = sha
	oversized := append(append([]byte{}, data...), bytes.Repeat([]byte("y"), 4096)...)
	provider.objects[media.QuarantineKeyFor(key)] = oversized
	provider.mimes[media.QuarantineKeyFor(key)] = "image/png"
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)

	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
	if !errors.Is(err, media.ErrConflict) || repo.activated || provider.promotedTo != "" {
		t.Fatalf("oversized stream must not activate: err=%v activated=%v promoted=%q", err, repo.activated, provider.promotedTo)
	}
}

func TestPresignAndCompleteFailClosedWithoutQuarantineCapability(t *testing.T) {
	provider := &providerStub{available: true}
	repo := &repoStub{}
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)
	_, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-1",
		SHA256: strings.Repeat("a", 64), MimeType: "image/png", SizeBytes: 100,
	})
	if !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("provider without quarantine must fail closed at presign, got %v", err)
	}
	if repo.reserved.ObjectKey != "" {
		t.Fatalf("no asset may be reserved for an unverifiable provider: %+v", repo.reserved)
	}

	hash := strings.Repeat("b", 64)
	key := "questions/v2/Q-1/" + hash + ".png"
	repo2 := &repoStub{asset: pendingAsset(key, "image/png", 100, hash)}
	provider2 := &providerStub{available: true, head: media.ObjectInfo{Exists: true, SizeBytes: 100, MimeType: "image/png", SHA256: hash}}
	service2 := NewService(repo2, provider2, 1024*1024, 15*time.Minute)
	_, err = service2.Complete(context.Background(), mediaAdmin(), "asset-1")
	if !errors.Is(err, media.ErrUnavailable) || repo2.activated {
		t.Fatalf("provider without quarantine must fail closed at complete: err=%v activated=%v", err, repo2.activated)
	}
}

func TestPresignExpiredPendingTakeoverByAnotherTeacher(t *testing.T) {
	hash := strings.Repeat("c", 64)
	key := "questions/v2/Q-1/" + hash + ".png"
	expired := time.Now().UTC().Add(-time.Minute)
	repo := &repoStub{live: media.Asset{
		ID: "asset-poisoned", ObjectKey: key, PublicURL: "https://cdn.example/" + key,
		Status: media.StatusPendingUpload, CreatedBy: "teacher-poisoner",
		MimeType: "image/png", SizeBytes: 100, SHA256: hash, UploadExpiresAt: &expired,
	}}
	provider := newQuarantineStub()
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)
	legit := identity.User{ID: "teacher-legit", Roles: []identity.Role{identity.RoleTeacher}}

	result, err := service.Presign(context.Background(), legit, PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-1", SHA256: hash, MimeType: "image/png", SizeBytes: 100,
	})
	if err != nil {
		t.Fatalf("expired pending reservation must be takeover-able: %v", err)
	}
	if !result.UploadRequired || result.Asset.CreatedBy != legit.ID {
		t.Fatalf("takeover must transfer ownership to the legit uploader: %+v", result.Asset)
	}
	if !media.IsQuarantineKey(provider.presignedKey) {
		t.Fatalf("takeover upload must target quarantine, got %q", provider.presignedKey)
	}
}

func TestPresignUnexpiredPendingStaysOwnerOnly(t *testing.T) {
	hash := strings.Repeat("d", 64)
	key := "questions/v2/Q-1/" + hash + ".png"
	expires := time.Now().UTC().Add(5 * time.Minute)
	repo := &repoStub{live: media.Asset{
		ID: "asset-1", ObjectKey: key, PublicURL: "https://cdn.example/" + key,
		Status: media.StatusPendingUpload, CreatedBy: "teacher-owner",
		MimeType: "image/png", SizeBytes: 100, SHA256: hash, UploadExpiresAt: &expires,
	}}
	service := NewService(repo, newQuarantineStub(), 1024*1024, 15*time.Minute)
	other := identity.User{ID: "teacher-other", Roles: []identity.Role{identity.RoleTeacher}}
	_, err := service.Presign(context.Background(), other, PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-1", SHA256: hash, MimeType: "image/png", SizeBytes: 100,
	})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("unexpired pending upload must stay owner-only, got %v", err)
	}
}

func TestCompleteMagicBytesForDocumentsAudioAndVideo(t *testing.T) {
	cases := []struct {
		name string
		mime string
		ext  string
		good []byte
	}{
		{"pdf", "application/pdf", "pdf", []byte("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n")},
		{"mp3 id3", "audio/mpeg", "mp3", append([]byte("ID3\x04\x00\x00\x00\x00\x00\x00"), bytes.Repeat([]byte{0}, 32)...)},
		{"m4a ftyp", "audio/mp4", "m4a", []byte("\x00\x00\x00\x18ftypM4A \x00\x00\x00\x00M4A mp42")},
		{"webm audio", "audio/webm", "webm", append([]byte{0x1a, 0x45, 0xdf, 0xa3}, bytes.Repeat([]byte{0}, 32)...)},
		{"ogg audio", "audio/ogg", "ogg", append([]byte("OggS\x00\x02"), bytes.Repeat([]byte{0}, 32)...)},
		{"mp4 video", "video/mp4", "mp4", []byte("\x00\x00\x00\x18ftypisom\x00\x00\x00\x00isomiso2")},
		{"webm video", "video/webm", "webm", append([]byte{0x1a, 0x45, 0xdf, 0xa3}, bytes.Repeat([]byte{0}, 32)...)},
	}
	for _, tc := range cases {
		t.Run(tc.name+" accepted", func(t *testing.T) {
			sha := shaOf(tc.good)
			key := "questions/v2/Q-1/" + sha + "." + tc.ext
			asset := pendingAsset(key, tc.mime, int64(len(tc.good)), sha)
			if media.IsPrivateObjectKey(key) {
				asset.PublicURL = ""
			}
			repo := &repoStub{asset: asset}
			provider := newQuarantineStub()
			provider.headSHA = sha
			provider.objects[media.QuarantineKeyFor(key)] = tc.good
			provider.mimes[media.QuarantineKeyFor(key)] = tc.mime
			service := NewService(repo, provider, 1024*1024, 15*time.Minute)
			if _, err := service.Complete(context.Background(), mediaAdmin(), "asset-1"); err != nil {
				t.Fatalf("valid %s bytes must complete: %v", tc.name, err)
			}
			if !repo.activated || provider.promotedTo != key {
				t.Fatalf("valid %s must promote+activate", tc.name)
			}
		})
		t.Run(tc.name+" garbage rejected", func(t *testing.T) {
			garbage := bytes.Repeat([]byte("z"), len(tc.good))
			sha := shaOf(garbage)
			key := "questions/v2/Q-1/" + sha + "." + tc.ext
			asset := pendingAsset(key, tc.mime, int64(len(garbage)), sha)
			if media.IsPrivateObjectKey(key) {
				asset.PublicURL = ""
			}
			repo := &repoStub{asset: asset}
			provider := newQuarantineStub()
			provider.headSHA = sha
			provider.objects[media.QuarantineKeyFor(key)] = garbage
			provider.mimes[media.QuarantineKeyFor(key)] = tc.mime
			service := NewService(repo, provider, 1024*1024, 15*time.Minute)
			_, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
			if !errors.Is(err, media.ErrConflict) || repo.activated {
				t.Fatalf("garbage %s must not activate: err=%v activated=%v", tc.name, err, repo.activated)
			}
		})
	}
}

// swapOnFirstReadReader replaces the quarantine object the moment the
// verification stream starts reading, modelling a reused presigned PUT
// landing while completion is in flight.
type swapOnFirstReadReader struct {
	inner  io.Reader
	swap   func()
	swaped bool
}

func (r *swapOnFirstReadReader) Read(p []byte) (int, error) {
	if !r.swaped {
		r.swaped = true
		r.swap()
	}
	return r.inner.Read(p)
}

func TestCompletePromotesStagedBytesNotSwappedQuarantineBytes(t *testing.T) {
	legit := testPNG(t)
	sha := shaOf(legit)
	poison := bytes.Repeat([]byte("p"), len(legit)) // same size, reusable-PUT payload
	key := "questions/v2/Q-1/" + sha + ".png"
	quarantineKey := media.QuarantineKeyFor(key)

	cases := []struct {
		name  string
		plant func(provider *quarantineStub)
	}{
		{"swap after verification before promotion", func(provider *quarantineStub) {
			provider.onStagedCommit = func() { provider.objects[quarantineKey] = poison }
		}},
		{"swap during verification stream", func(provider *quarantineStub) {
			provider.wrapQuarantineReader = func(inner io.Reader) io.Reader {
				return &swapOnFirstReadReader{inner: inner, swap: func() {
					provider.objects[quarantineKey] = poison
				}}
			}
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo := &repoStub{asset: pendingAsset(key, "image/png", int64(len(legit)), sha)}
			provider := newQuarantineStub()
			provider.headSHA = sha
			provider.objects[quarantineKey] = legit
			provider.mimes[quarantineKey] = "image/png"
			tc.plant(provider)
			service := NewService(repo, provider, 1024*1024, 15*time.Minute)

			asset, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
			if err != nil {
				t.Fatalf("verified staged bytes must complete: %v", err)
			}
			if !repo.activated || asset.Status != media.StatusActive {
				t.Fatalf("expected active asset: %+v", asset)
			}
			if !bytes.Equal(provider.objects[key], legit) {
				t.Fatal("final object must hold the verified bytes, not the swapped quarantine bytes")
			}
			if bytes.Equal(provider.objects[key], poison) {
				t.Fatal("poisoned quarantine bytes were promoted")
			}
			if !media.IsStagedKey(provider.promotedFrom) {
				t.Fatalf("promotion source must be the staged key, got %q", provider.promotedFrom)
			}
			if _, ok := provider.objects[quarantineKey]; ok {
				t.Fatal("quarantine object must be deleted after completion")
			}
			if _, ok := provider.objects[provider.stagedKey]; ok {
				t.Fatal("staged object must be deleted after completion")
			}
		})
	}
}

func TestCompleteActiveAssetRequiresStaffRole(t *testing.T) {
	sha := strings.Repeat("a", 64)
	key := "questions/v2/Q-1/" + sha + ".png"
	active := pendingAsset(key, "image/png", 100, sha)
	active.Status = media.StatusActive
	active.UploadExpiresAt = nil
	repo := &repoStub{asset: active}
	service := NewService(repo, newQuarantineStub(), 1024*1024, 15*time.Minute)

	for _, actor := range []identity.User{
		{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}},
		{ID: "parent-1", Roles: []identity.Role{identity.RoleParent}},
		{ID: "supervisor-1", Roles: []identity.Role{identity.RoleSupervisor}},
		{ID: "school-admin-1", Roles: []identity.Role{identity.RoleSchoolAdmin}},
	} {
		asset, err := service.Complete(context.Background(), actor, "asset-1")
		if !errors.Is(err, ErrForbidden) {
			t.Fatalf("non-staff %v completing an active asset must be forbidden, got %v", actor.Roles, err)
		}
		if asset.ID != "" || asset.ObjectKey != "" || asset.PublicURL != "" {
			t.Fatalf("non-staff completion must not return asset data: %+v", asset)
		}
	}
	// Staff keep the idempotent path even when they do not own the asset.
	teacher := identity.User{ID: "teacher-other", Roles: []identity.Role{identity.RoleTeacher}}
	asset, err := service.Complete(context.Background(), teacher, "asset-1")
	if err != nil || asset.Status != media.StatusActive {
		t.Fatalf("staff completing an active asset must stay idempotent: err=%v asset=%+v", err, asset)
	}
}

func TestCompleteActivateCarriesOwnerAndAdminOverride(t *testing.T) {
	data := testPNG(t)
	sha := shaOf(data)
	key := "questions/v2/Q-1/" + sha + ".png"

	// Teacher owner: activation must not claim an admin bypass, so the SQL
	// owner guard is what authorises it.
	asset := pendingAsset(key, "image/png", int64(len(data)), sha)
	asset.CreatedBy = "teacher-owner"
	repo := &repoStub{asset: asset}
	provider := newQuarantineStub()
	provider.headSHA = sha
	provider.objects[media.QuarantineKeyFor(key)] = data
	provider.mimes[media.QuarantineKeyFor(key)] = "image/png"
	service := NewService(repo, provider, 1024*1024, 15*time.Minute)
	teacher := identity.User{ID: "teacher-owner", Roles: []identity.Role{identity.RoleTeacher}}
	if _, err := service.Complete(context.Background(), teacher, "asset-1"); err != nil {
		t.Fatalf("teacher owner completion: %v", err)
	}
	if repo.activateActor != "teacher-owner" || repo.activateAdminBypass {
		t.Fatalf("teacher activation must carry owner without admin bypass: actor=%q bypass=%v",
			repo.activateActor, repo.activateAdminBypass)
	}

	// Admin completing another staff member's reservation: explicit override.
	repo2 := &repoStub{asset: asset}
	provider2 := newQuarantineStub()
	provider2.headSHA = sha
	provider2.objects[media.QuarantineKeyFor(key)] = data
	provider2.mimes[media.QuarantineKeyFor(key)] = "image/png"
	service2 := NewService(repo2, provider2, 1024*1024, 15*time.Minute)
	if _, err := service2.Complete(context.Background(), mediaAdmin(), "asset-1"); err != nil {
		t.Fatalf("admin completion of teacher reservation: %v", err)
	}
	if !repo2.activateAdminBypass {
		t.Fatal("admin activation must carry the explicit override for the SQL guard")
	}
}
