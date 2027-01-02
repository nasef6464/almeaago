package application

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

const draftID = "11111111-2222-7333-8444-555555555555"
const draftKey = "question-drafts/figures/v1/fixture.webp"

func TestDraftFigureActiveObjectStillPrivate(t *testing.T) {
	ctx := context.Background()
	if !media.IsPrivateObjectKey(draftKey) {
		t.Error("draft object must be stored in a private bucket")
	}
	asset := media.Asset{ID: draftID, ObjectKey: draftKey, Status: media.StatusActive, CreatedBy: mediaAdmin().ID}
	r := &repoStub{live: asset}
	s := NewService(r, &providerStub{available: true}, 1024, time.Minute)
	for _, actor := range []identity.User{{ID: "student", Roles: []identity.Role{identity.RoleStudent}}, {ID: "teacher", Roles: []identity.Role{identity.RoleTeacher}}} {
		if _, err := s.Get(ctx, actor, draftID); !errors.Is(err, media.ErrNotFound) {
			t.Errorf("unreleased asset metadata disclosed: %v", err)
		}
		if _, err := s.Complete(ctx, actor, draftID); !errors.Is(err, ErrForbidden) {
			t.Errorf("existing completion path discloses private metadata: %v", err)
		}
	}
	if _, err := s.Get(ctx, mediaAdmin(), draftID); err != nil {
		t.Errorf("admin preview metadata lost: %v", err)
	}
}

func TestLegacyMetadataCompletionCannotActivateDraftFigure(t *testing.T) {
	hash := strings.Repeat("4", 64)
	until := time.Now().Add(time.Minute)
	r := &repoStub{asset: media.Asset{ID: draftID, ObjectKey: draftKey, SHA256: hash, SizeBytes: 42, MimeType: "image/webp", Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID, UploadExpiresAt: &until}}
	p := &privateMetadataStub{providerStub: providerStub{available: true, head: media.ObjectInfo{Exists: true, SizeBytes: 42, MimeType: "image/webp", SHA256: hash}}}
	s := NewService(r, p, 1024, time.Minute)
	ctx := context.Background()
	if _, err := s.Complete(ctx, mediaAdmin(), draftID); !errors.Is(err, ErrForbidden) || r.activated || p.headCalls != 0 {
		t.Fatalf("generic HEAD metadata path must never activate a draft figure: %v", err)
	}
	result, err := s.Presign(ctx, mediaAdmin(), PresignInput{Kind: media.UploadQuestionDraftFigure, QuestionCode: "CHEM26-Q1", SHA256: hash, SizeBytes: 42, MimeType: "image/webp"})
	if !errors.Is(err, ErrInvalidInput) || result.Target != nil {
		t.Fatalf("legacy upload route must not authorize a private figure: %v", err)
	}
}

type privateMetadataStub struct{ providerStub }

func (*privateMetadataStub) PublicURL(string) string                          { return "" }
func (*privateMetadataStub) PresignGet(string, time.Duration) (string, error) { return "", nil }

const validTinyWebP = "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"

type draftTestRepo struct {
	repoStub
	registers int
}

func (*draftTestRepo) CheckDraftFigureTarget(context.Context, string, int) error { return nil }
func (r *draftTestRepo) RegisterDraftFigure(_ context.Context, _ string, qid string, rev int, asset media.ReserveRequest) (media.Asset, error) {
	r.registers++
	if asset.ObjectKey != media.DraftFigureScope(qid, rev)+asset.SHA256+".webp" || asset.PublicURL != "" {
		return media.Asset{}, media.ErrConflict
	}
	return media.Asset{ID: draftID, Status: media.StatusActive, SHA256: asset.SHA256}, nil
}

type draftTestStorage struct {
	providerStub
	data     []byte
	noChange bool
	writes   int
}

func (*draftTestStorage) PublicURL(string) string { return "" }

func (p *draftTestStorage) PutDraftFigureOnce(_ context.Context, _ string, body []byte) error {
	p.writes++
	if p.noChange {
		return media.ErrConflict
	}
	p.data = append([]byte(nil), body...)
	return nil
}
func (p *draftTestStorage) ReadDraftFigure(context.Context, string, int64) ([]byte, error) {
	return p.data, nil
}

func TestAdminDraftUploadVerifiesActualStoredBytesBeforeRegistration(t *testing.T) {
	data, err := base64.StdEncoding.DecodeString(validTinyWebP)
	if err != nil {
		t.Fatal(err)
	}
	repo := &draftTestRepo{}
	store := &draftTestStorage{providerStub: providerStub{available: true}}
	svc := NewService(repo, store, 1024, time.Minute)
	ctx := context.Background()
	run := func(digest string, data []byte) error {
		_, err := svc.UploadDraftFigure(ctx, mediaAdmin(), draftID, 2, digest, bytes.NewReader(data))
		return err
	}
	if e := run(strings.Repeat("e", 64), data); !errors.Is(e, ErrInvalidInput) {
		t.Fatalf("client checksum substituted for bytes: %v", e)
	}
	invalid := append([]byte(nil), data...)
	invalid[4] = 0
	if e := run(draftSHA(invalid), invalid); !errors.Is(e, ErrInvalidInput) {
		t.Fatalf("invalid WebP registered: %v", e)
	}
	if store.writes != 0 || repo.registers != 0 {
		t.Fatal("invalid image reached storage")
	}
	if e := run(draftSHA(data), data); e != nil || repo.registers != 1 {
		t.Fatalf("verified bytes were not registered: %v", e)
	}
	store.noChange = true
	if e := run(draftSHA(data), data); e != nil || repo.registers != 2 {
		t.Fatalf("same-scope identical retry failed: %v", e)
	}
	store.data = append([]byte(nil), data...)
	store.data[len(data)-1] ^= 1
	if e := run(draftSHA(data), data); !errors.Is(e, media.ErrConflict) || repo.registers != 2 {
		t.Fatalf("different stored bytes registered using claimed metadata: %v", e)
	}
}

type draftVerifyStorage struct {
	draftTestStorage
	verifyCalls int
	readCalls   int
}

func (p *draftVerifyStorage) ReadDraftFigure(context.Context, string, int64) ([]byte, error) {
	p.readCalls++
	return p.data, nil
}

func (p *draftVerifyStorage) VerifyDraftFigure(_ context.Context, _ string, sha string, size int64) error {
	p.verifyCalls++
	if int64(len(p.data)) != size || draftSHA(p.data) != sha {
		return media.ErrConflict
	}
	return nil
}

// The read-back proof must stream (VerifyDraftFigure) when the provider
// supports it, not load a second full copy of the figure.
func TestDraftUploadPrefersStreamingVerify(t *testing.T) {
	data, err := base64.StdEncoding.DecodeString(validTinyWebP)
	if err != nil {
		t.Fatal(err)
	}
	repo := &draftTestRepo{}
	store := &draftVerifyStorage{draftTestStorage: draftTestStorage{providerStub: providerStub{available: true}}}
	svc := NewService(repo, store, 1024, time.Minute)
	if _, err := svc.UploadDraftFigure(context.Background(), mediaAdmin(), draftID, 2, draftSHA(data), bytes.NewReader(data)); err != nil {
		t.Fatal(err)
	}
	if store.verifyCalls != 1 || store.readCalls != 0 || repo.registers != 1 {
		t.Fatalf("verify=%d read=%d registers=%d", store.verifyCalls, store.readCalls, repo.registers)
	}
}

// While the single heavy-upload lane is occupied, a queued upload holds no
// bytes and abandons on context cancellation instead of piling up decodes.
func TestDraftUploadLaneQueuesAndCancels(t *testing.T) {
	data, err := base64.StdEncoding.DecodeString(validTinyWebP)
	if err != nil {
		t.Fatal(err)
	}
	repo := &draftTestRepo{}
	store := &draftTestStorage{providerStub: providerStub{available: true}}
	svc := NewService(repo, store, 1024, time.Minute)
	svc.draftUploadLane <- struct{}{} // occupy the lane
	defer func() { <-svc.draftUploadLane }()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := svc.UploadDraftFigure(ctx, mediaAdmin(), draftID, 2, draftSHA(data), bytes.NewReader(data)); !errors.Is(err, context.Canceled) {
		t.Fatalf("queued upload error = %v, want context.Canceled", err)
	}
	if store.writes != 0 || repo.registers != 0 {
		t.Fatal("queued upload reached storage")
	}
}
