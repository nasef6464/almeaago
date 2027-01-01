package application

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

type sceneRepo struct {
	repoStub
	value []byte
}

func (r *sceneRepo) FigureSource(_ context.Context, _ string, data []byte) ([]byte, error) {
	if data != nil {
		r.value = data
	}
	return r.value, nil
}
func TestPrivateEditableScene(t *testing.T) {
	ctx := context.Background()
	actor := mediaAdmin()
	id := "aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa"
	now := time.Now()
	repo := &sceneRepo{}
	repo.asset = media.Asset{ID: id, CreatedBy: actor.ID, ObjectKey: "questions/v2/demo.webp", MimeType: "image/webp", VerifiedAt: &now, Status: media.StatusActive}
	data := []byte(`{"version":2,"width":720,"height":360,"basePng":"","labels":[],"shapes":[{"mode":"line","x1":10,"y1":20,"x2":320,"y2":240,"width":2,"color":"#112233"}]}`)
	s := NewService(repo, nil, 1, time.Minute)
	if _, err := s.FigureSource(ctx, actor, id, data); err != nil {
		t.Fatal(err)
	}
	reopened, err := NewService(repo, nil, 1, time.Minute).FigureSource(ctx, actor, id, nil)
	if err != nil || string(reopened) != string(data) {
		t.Fatal("source lost", err)
	}
	for _, bad := range []string{"{}", string(data) + "{}", strings.Replace(string(data), "320", "900", 1)} {
		if _, err := s.FigureSource(ctx, actor, id, []byte(bad)); !errors.Is(err, ErrInvalidInput) {
			t.Fatal("invalid scene accepted", err)
		}
	}
	actor.Roles = nil
	if _, err := s.FigureSource(ctx, actor, id, nil); !errors.Is(err, ErrForbidden) {
		t.Fatal("unexpected access", err)
	}
	actor.Roles = []identity.Role{identity.RoleTeacher}
	actor.ID = "other"
	if _, err := s.FigureSource(ctx, actor, id, nil); !errors.Is(err, media.ErrNotFound) {
		t.Fatal("not owner", err)
	}
}

type repoStub struct {
	live      media.Asset
	liveErr   error
	reserved  media.ReserveRequest
	asset     media.Asset
	activated bool
}

func (r *repoStub) FindLiveBySHA(context.Context, string) (media.Asset, error) {
	if r.liveErr != nil {
		return media.Asset{}, r.liveErr
	}
	if r.live.ID == "" {
		return media.Asset{}, media.ErrNotFound
	}
	return r.live, nil
}

func (r *repoStub) Reserve(_ context.Context, actor string, request media.ReserveRequest) (media.Asset, error) {
	r.reserved = request
	r.asset = media.Asset{
		ID:              "asset-1",
		ObjectKey:       request.ObjectKey,
		PublicURL:       request.PublicURL,
		MimeType:        request.MimeType,
		SizeBytes:       request.SizeBytes,
		SHA256:          request.SHA256,
		Status:          media.StatusPendingUpload,
		CreatedBy:       actor,
		UploadExpiresAt: &request.UploadExpiresAt,
	}
	return r.asset, nil
}

func (r *repoStub) RefreshPending(_ context.Context, _ string, _ string, expires time.Time) (media.Asset, error) {
	row := r.live
	row.UploadExpiresAt = &expires
	return row, nil
}

func (r *repoStub) Get(context.Context, string) (media.Asset, error) {
	if r.asset.ID != "" {
		return r.asset, nil
	}
	return r.live, nil
}

func (r *repoStub) Activate(_ context.Context, _ string, _ string, _ media.ObjectInfo) (media.Asset, error) {
	r.activated = true
	row := r.asset
	row.Status = media.StatusActive
	now := time.Now()
	row.VerifiedAt = &now
	return row, nil
}

type providerStub struct {
	available    bool
	presignCalls int
	headCalls    int
	head         media.ObjectInfo
	headErr      error
}

func (p *providerStub) Available() bool { return p.available }

func (p *providerStub) PresignPut(key, mimeType, sha256 string, expires time.Duration) (media.UploadTarget, error) {
	p.presignCalls++
	return media.UploadTarget{
		URL:       "https://r2.example/" + key,
		Headers:   map[string]string{"Content-Type": mimeType, "x-amz-meta-sha256": sha256},
		ExpiresAt: time.Now().Add(expires),
	}, nil
}

func (p *providerStub) Head(context.Context, string) (media.ObjectInfo, error) {
	p.headCalls++
	return p.head, p.headErr
}

func (p *providerStub) PublicURL(key string) string {
	return "https://cdn.example/" + key
}

func mediaAdmin() identity.User {
	return identity.User{ID: "11111111-1111-7111-8111-111111111111", Roles: []identity.Role{identity.RoleAdmin}}
}

func TestPresignQuestionImageUsesHashAddressedR2Key(t *testing.T) {
	repo := &repoStub{}
	provider := &providerStub{available: true}
	service := NewService(repo, provider, 10*1024*1024, 15*time.Minute)
	hash := strings.Repeat("a", 64)

	result, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
		Kind:         media.UploadQuestionImage,
		QuestionCode: "Q-001",
		SHA256:       hash,
		MimeType:     "image/webp",
		SizeBytes:    12345,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	expectedKey := "questions/v2/Q-001/" + hash + ".webp"
	if repo.reserved.ObjectKey != expectedKey {
		t.Fatalf("unexpected key %q", repo.reserved.ObjectKey)
	}
	if !result.UploadRequired || result.Target == nil || provider.presignCalls != 1 {
		t.Fatalf("expected direct upload target: %#v", result)
	}
	if repo.reserved.PublicURL != "https://cdn.example/"+expectedKey {
		t.Fatalf("unexpected public URL %q", repo.reserved.PublicURL)
	}
}

func TestPresignReusesVerifiedHashWithoutReupload(t *testing.T) {
	hash := strings.Repeat("b", 64)
	repo := &repoStub{live: media.Asset{
		ID: "asset-existing", Status: media.StatusActive, MimeType: "image/webp",
		SizeBytes: 100, SHA256: hash, PublicURL: "https://cdn.example/existing.webp",
	}}
	provider := &providerStub{available: true}
	service := NewService(repo, provider, 1024, 15*time.Minute)

	result, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
		Kind: media.UploadQuestionImportImage, QuestionCode: "Q-002",
		SHA256: hash, MimeType: "image/webp", SizeBytes: 100,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.UploadRequired || result.Target != nil || result.Asset.ID != "asset-existing" {
		t.Fatalf("expected verified asset reuse: %#v", result)
	}
	if provider.presignCalls != 0 {
		t.Fatalf("expected no new upload URL, got %d calls", provider.presignCalls)
	}
}

func TestPresignRejectsPendingAssetReservedOnDifferentProvider(t *testing.T) {
	hash := strings.Repeat("e", 64)
	key := "questions/v2/Q-1/" + hash + ".webp"
	repo := &repoStub{live: media.Asset{
		ID: "asset-old", ObjectKey: key, PublicURL: "https://old-r2.example/" + key,
		Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID,
		MimeType: "image/webp", SizeBytes: 100, SHA256: hash,
	}}
	provider := &providerStub{available: true}
	service := NewService(repo, provider, 1024, 15*time.Minute)
	_, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-1", SHA256: hash, MimeType: "image/webp", SizeBytes: 100,
	})
	if !errors.Is(err, media.ErrConflict) || provider.presignCalls != 0 {
		t.Fatalf("cannot resume old-provider pending reservation: %v, presigns=%d", err, provider.presignCalls)
	}
}

func TestCompleteRejectsPendingAssetReservedOnDifferentProvider(t *testing.T) {
	hash := strings.Repeat("f", 64)
	key := "questions/v2/Q-1/" + hash + ".webp"
	expires := time.Now().UTC().Add(time.Minute)
	repo := &repoStub{asset: media.Asset{
		ID: "asset-old", ObjectKey: key, PublicURL: "https://old-r2.example/" + key,
		Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID,
		MimeType: "image/webp", SizeBytes: 100, SHA256: hash, UploadExpiresAt: &expires,
	}}
	provider := &providerStub{available: true, head: media.ObjectInfo{
		Exists: true, SizeBytes: 100, MimeType: "image/webp", SHA256: hash,
	}}
	service := NewService(repo, provider, 1024, 15*time.Minute)
	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-old")
	if !errors.Is(err, media.ErrConflict) || repo.activated || provider.headCalls != 0 {
		t.Fatalf("cannot activate old-provider URL: %v, activated=%t headCalls=%d", err, repo.activated, provider.headCalls)
	}
}

func TestCompleteRejectsR2MetadataMismatch(t *testing.T) {
	hash := strings.Repeat("c", 64)
	expires := time.Now().UTC().Add(5 * time.Minute)
	repo := &repoStub{asset: media.Asset{
		ID: "asset-1", ObjectKey: "questions/v2/Q-1/" + hash + ".webp",
		MimeType: "image/webp", SizeBytes: 100, SHA256: hash,
		Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID, UploadExpiresAt: &expires,
	}}
	provider := &providerStub{available: true, head: media.ObjectInfo{
		Exists: true, SizeBytes: 101, MimeType: "image/webp", SHA256: hash,
	}}
	service := NewService(repo, provider, 1024, 15*time.Minute)

	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
	if !errors.Is(err, media.ErrConflict) {
		t.Fatalf("expected conflict, got %v", err)
	}
	if repo.activated {
		t.Fatal("mismatched object must not become active")
	}
}

func TestCompleteActivatesOnlyVerifiedObject(t *testing.T) {
	hash := strings.Repeat("d", 64)
	key := "questions/v2/Q-1/" + hash + ".webp"
	expires := time.Now().UTC().Add(5 * time.Minute)
	repo := &repoStub{asset: media.Asset{
		ID: "asset-1", ObjectKey: key, PublicURL: "https://cdn.example/" + key,
		MimeType: "image/webp", SizeBytes: 100, SHA256: hash,
		Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID, UploadExpiresAt: &expires,
	}}
	provider := &providerStub{available: true, head: media.ObjectInfo{
		Exists: true, SizeBytes: 100, MimeType: "image/webp", SHA256: hash,
	}}
	service := NewService(repo, provider, 1024, 15*time.Minute)

	asset, err := service.Complete(context.Background(), mediaAdmin(), "asset-1")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !repo.activated || asset.Status != media.StatusActive {
		t.Fatalf("expected active verified asset: %#v", asset)
	}
}

func TestCompleteRejectsExpiredSignedUploadBeforeProviderHead(t *testing.T) {
	hash := strings.Repeat("9", 64)
	expires := time.Now().UTC().Add(-time.Minute)
	repo := &repoStub{asset: media.Asset{
		ID: "asset-expired", ObjectKey: "questions/v2/Q-EXPIRED/" + hash + ".webp",
		MimeType: "image/webp", SizeBytes: 100, SHA256: hash,
		Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID, UploadExpiresAt: &expires,
	}}
	provider := &providerStub{available: true, head: media.ObjectInfo{
		Exists: true, SizeBytes: 100, MimeType: "image/webp", SHA256: hash,
	}}
	service := NewService(repo, provider, 1024, 15*time.Minute)

	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-expired")
	if !errors.Is(err, media.ErrConflict) {
		t.Fatalf("expected expired upload conflict, got %v", err)
	}
	if provider.headCalls != 0 || repo.activated {
		t.Fatalf("expired authorization must fail before provider HEAD/activation: head=%d active=%v", provider.headCalls, repo.activated)
	}
}

func TestCompleteRejectsPendingUploadWithoutRecordedExpiry(t *testing.T) {
	hash := strings.Repeat("8", 64)
	repo := &repoStub{asset: media.Asset{
		ID: "asset-no-expiry", ObjectKey: "questions/v2/Q-NOEXP/" + hash + ".webp",
		MimeType: "image/webp", SizeBytes: 100, SHA256: hash,
		Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID,
	}}
	provider := &providerStub{available: true}
	service := NewService(repo, provider, 1024, 15*time.Minute)

	_, err := service.Complete(context.Background(), mediaAdmin(), "asset-no-expiry")
	if !errors.Is(err, media.ErrConflict) {
		t.Fatalf("expected missing-expiry conflict, got %v", err)
	}
	if provider.headCalls != 0 || repo.activated {
		t.Fatalf("missing expiry must fail before provider HEAD/activation: head=%d active=%v", provider.headCalls, repo.activated)
	}
}

func TestPresignRejectsOversizedUpload(t *testing.T) {
	service := NewService(&repoStub{}, &providerStub{available: true}, 1024, 15*time.Minute)
	_, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-LARGE",
		SHA256: strings.Repeat("7", 64), MimeType: "image/webp", SizeBytes: 1025,
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected oversized input rejection, got %v", err)
	}
}

func TestPresignRejectsUnsupportedImageMime(t *testing.T) {
	service := NewService(&repoStub{}, &providerStub{available: true}, 1024, 15*time.Minute)
	_, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-1",
		SHA256: strings.Repeat("e", 64), MimeType: "image/svg+xml", SizeBytes: 100,
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input, got %v", err)
	}
}

func TestPresignRejectsNonStaffActor(t *testing.T) {
	service := NewService(&repoStub{}, &providerStub{available: true}, 1024, 15*time.Minute)
	_, err := service.Presign(context.Background(), identity.User{
		ID: "student-1", Roles: []identity.Role{identity.RoleStudent},
	}, PresignInput{
		Kind: media.UploadQuestionImage, QuestionCode: "Q-1",
		SHA256: strings.Repeat("f", 64), MimeType: "image/webp", SizeBytes: 100,
	})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
}

func TestGetAllowsStudentToReadActiveQuestionImage(t *testing.T) {
	asset := media.Asset{
		ID: "asset-question", Status: media.StatusActive, MimeType: "image/png",
		PublicURL: "https://cdn.example/questions/v2/Q-1/image.png",
		CreatedBy: mediaAdmin().ID,
	}
	service := NewService(&repoStub{live: asset}, &providerStub{available: true}, 1024, 15*time.Minute)
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}

	got, err := service.Get(context.Background(), student, asset.ID)
	if err != nil {
		t.Fatalf("student must read active question media: %v", err)
	}
	if got.ID != asset.ID || got.PublicURL != asset.PublicURL {
		t.Fatalf("unexpected asset projection: %#v", got)
	}
}

func TestGetHidesPendingQuestionImageFromOtherStudent(t *testing.T) {
	asset := media.Asset{
		ID: "asset-pending", Status: media.StatusPendingUpload, MimeType: "image/png",
		CreatedBy: mediaAdmin().ID,
	}
	service := NewService(&repoStub{live: asset}, &providerStub{available: true}, 1024, 15*time.Minute)
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}

	_, err := service.Get(context.Background(), student, asset.ID)
	if !errors.Is(err, media.ErrNotFound) {
		t.Fatalf("pending question media must not be exposed to a student: %v", err)
	}
}

func TestPresignCourseAndLessonMediaKinds(t *testing.T) {
	t.Run("course thumbnail is public", func(t *testing.T) {
		repo := &repoStub{}
		service := NewService(repo, &providerStub{available: true}, 10*1024*1024, 15*time.Minute)
		res, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
			Kind: media.UploadCourseThumbnail, QuestionCode: "CRS-1",
			SHA256: strings.Repeat("a", 64), MimeType: "image/webp", SizeBytes: 512,
		})
		if err != nil {
			t.Fatalf("expected thumbnail presign success, got %v", err)
		}
		if res.Asset.PublicURL == "" || !strings.HasPrefix(res.Asset.ObjectKey, "courses/thumbnails/v1/CRS-1/") {
			t.Fatalf("expected public thumbnail url/key, got %#v", res.Asset)
		}
	})

	t.Run("course document is private", func(t *testing.T) {
		repo := &repoStub{}
		service := NewService(repo, &providerStub{available: true}, 10*1024*1024, 15*time.Minute)
		res, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
			Kind: media.UploadCourseDocument, QuestionCode: "CRS-1",
			SHA256: strings.Repeat("b", 64), MimeType: "application/pdf", SizeBytes: 1024,
		})
		if err != nil {
			t.Fatalf("expected course document presign success, got %v", err)
		}
		if res.Asset.PublicURL != "" || !strings.HasPrefix(res.Asset.ObjectKey, "courses/documents/v1/CRS-1/") {
			t.Fatalf("expected private course document without public url, got %#v", res.Asset)
		}
	})

	t.Run("lesson video accepts mp4/webm and stays private", func(t *testing.T) {
		repo := &repoStub{}
		service := NewService(repo, &providerStub{available: true}, 100*1024*1024, 15*time.Minute)
		res, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
			Kind: media.UploadLessonVideo, QuestionCode: "LES-1",
			SHA256: strings.Repeat("c", 64), MimeType: "video/mp4", SizeBytes: 4096,
		})
		if err != nil {
			t.Fatalf("expected lesson video presign success, got %v", err)
		}
		if res.Asset.PublicURL != "" || !strings.HasPrefix(res.Asset.ObjectKey, "courses/videos/v1/LES-1/") {
			t.Fatalf("expected private lesson video without public url, got %#v", res.Asset)
		}
		_, err = service.Presign(context.Background(), mediaAdmin(), PresignInput{
			Kind: media.UploadLessonVideo, QuestionCode: "LES-1",
			SHA256: strings.Repeat("d", 64), MimeType: "image/png", SizeBytes: 512,
		})
		if !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected invalid input for non-video mime, got %v", err)
		}
	})

	t.Run("cross-privacy SHA dedupe is rejected with conflict", func(t *testing.T) {
		sha := strings.Repeat("9", 64)
		repo := &repoStub{
			live: media.Asset{
				ID:        "asset-public-1",
				ObjectKey: "questions/v2/Q-1/" + sha + ".pdf",
				PublicURL: "https://cdn.example/questions/v2/Q-1/" + sha + ".pdf",
				MimeType:  "application/pdf",
				SizeBytes: 2048,
				SHA256:    sha,
				Status:    media.StatusActive,
				CreatedBy: mediaAdmin().ID,
			},
		}
		service := NewService(repo, &providerStub{available: true}, 10*1024*1024, 15*time.Minute)
		_, err := service.Presign(context.Background(), mediaAdmin(), PresignInput{
			Kind: media.UploadCourseDocument, QuestionCode: "CRS-1",
			SHA256: sha, MimeType: "application/pdf", SizeBytes: 2048,
		})
		if !errors.Is(err, media.ErrConflict) {
			t.Fatalf("expected ErrConflict on public->private SHA reuse, got %v", err)
		}
	})
}

func TestPresignSharedFigureWithoutQuestionCodeUsesContentAddressedKeyAndDeduplicates(t *testing.T) {
	teacher := identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}
	otherTeacher := identity.User{ID: "teacher-2", Roles: []identity.Role{identity.RoleTeacher}}

	for _, tc := range []struct {
		name         string
		mime         string
		ext          string
		questionCode string
		shaChar      string
	}{
		{name: "webp without question code", mime: "image/webp", ext: "webp", questionCode: "", shaChar: "a"},
		{name: "png without question code", mime: "image/png", ext: "png", questionCode: "", shaChar: "b"},
		{name: "jpeg ignores valid question code in key", mime: "image/jpeg", ext: "jpg", questionCode: "BIO-01", shaChar: "c"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sha := strings.Repeat(tc.shaChar, 64)
			repo := &repoStub{}
			service := NewService(repo, &providerStub{available: true}, 2*1024*1024, 15*time.Minute)

			res, err := service.Presign(context.Background(), teacher, PresignInput{
				Kind:         media.UploadQuestionSharedFigure,
				QuestionCode: tc.questionCode,
				SHA256:       sha,
				MimeType:     tc.mime,
				SizeBytes:    2048,
			})
			if err != nil {
				t.Fatalf("expected shared figure presign success, got %v", err)
			}
			wantKey := "questions/shared/v1/" + sha + "." + tc.ext
			if !res.UploadRequired || res.Target == nil {
				t.Fatalf("expected direct upload target, got %+v", res)
			}
			if res.Asset.ObjectKey != wantKey {
				t.Fatalf("expected objectKey %q, got %q", wantKey, res.Asset.ObjectKey)
			}
			if res.Asset.PublicURL != "https://cdn.example/"+wantKey {
				t.Fatalf("expected public URL for shared figure, got %q", res.Asset.PublicURL)
			}

			// Reusing the same active SHA-256 by another author returns the existing asset without re-upload.
			activeAsset := res.Asset
			activeAsset.Status = media.StatusActive
			dedupeService := NewService(&repoStub{live: activeAsset}, &providerStub{available: true}, 2*1024*1024, 15*time.Minute)
			reused, err := dedupeService.Presign(context.Background(), otherTeacher, PresignInput{
				Kind:      media.UploadQuestionSharedFigure,
				SHA256:    sha,
				MimeType:  tc.mime,
				SizeBytes: 2048,
			})
			if err != nil {
				t.Fatalf("expected SHA deduplication reuse, got %v", err)
			}
			if reused.UploadRequired || reused.Target != nil || reused.Asset.ID != activeAsset.ID {
				t.Fatalf("expected uploadRequired=false and existing asset ID %q, got %+v", activeAsset.ID, reused)
			}
		})
	}
}

func TestPresignSharedFigureRejectsSVGInvalidInputsAndStudents(t *testing.T) {
	teacher := identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	sha := strings.Repeat("d", 64)
	service := NewService(&repoStub{}, &providerStub{available: true}, 1024, 15*time.Minute)

	for _, tc := range []struct {
		name  string
		actor identity.User
		input PresignInput
		want  error
	}{
		{
			name:  "rejects raw SVG mime",
			actor: teacher,
			input: PresignInput{Kind: media.UploadQuestionSharedFigure, SHA256: sha, MimeType: "image/svg+xml", SizeBytes: 256},
			want:  ErrInvalidInput,
		},
		{
			name:  "rejects SVG mime with parameters",
			actor: teacher,
			input: PresignInput{Kind: media.UploadQuestionSharedFigure, SHA256: sha, MimeType: "image/svg+xml; charset=utf-8", SizeBytes: 256},
			want:  ErrInvalidInput,
		},
		{
			name:  "rejects pdf mime",
			actor: teacher,
			input: PresignInput{Kind: media.UploadQuestionSharedFigure, SHA256: sha, MimeType: "application/pdf", SizeBytes: 256},
			want:  ErrInvalidInput,
		},
		{
			name:  "rejects oversized upload",
			actor: teacher,
			input: PresignInput{Kind: media.UploadQuestionSharedFigure, SHA256: sha, MimeType: "image/webp", SizeBytes: 1025},
			want:  ErrInvalidInput,
		},
		{
			name:  "rejects traversal in optional question code",
			actor: teacher,
			input: PresignInput{Kind: media.UploadQuestionSharedFigure, QuestionCode: "../evil", SHA256: sha, MimeType: "image/webp", SizeBytes: 256},
			want:  ErrInvalidInput,
		},
		{
			name:  "rejects non-staff student",
			actor: student,
			input: PresignInput{Kind: media.UploadQuestionSharedFigure, SHA256: sha, MimeType: "image/webp", SizeBytes: 256},
			want:  ErrForbidden,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := service.Presign(context.Background(), tc.actor, tc.input)
			if !errors.Is(err, tc.want) {
				t.Fatalf("expected %v, got %v", tc.want, err)
			}
		})
	}
}

type rejectedImageProvider struct{ *providerStub }

func (rejectedImageProvider) VerifyImage(context.Context, string, media.ObjectInfo) error {
	return media.ErrConflict
}

func TestImageVerificationFailurePreventsActivation(t *testing.T) {
	hash := strings.Repeat("a", 64)
	key := "questions/v2/Q-1/" + hash + ".jpg"
	expires := time.Now().UTC().Add(time.Minute)
	p := rejectedImageProvider{&providerStub{available: true, head: media.ObjectInfo{Exists: true, SizeBytes: 100, MimeType: "image/jpeg", SHA256: hash}}}
	repo := &repoStub{asset: media.Asset{ID: "a", ObjectKey: key, PublicURL: p.PublicURL(key), MimeType: "image/jpeg", SizeBytes: 100, SHA256: hash, Status: media.StatusPendingUpload, CreatedBy: mediaAdmin().ID, UploadExpiresAt: &expires}}
	_, err := NewService(repo, p, 1024, time.Minute).Complete(context.Background(), mediaAdmin(), "a")
	if !errors.Is(err, media.ErrConflict) || repo.activated || p.headCalls != 1 {
		t.Fatalf("activation=%v err=%v", repo.activated, err)
	}
}
