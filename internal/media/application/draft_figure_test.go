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

func TestDraftFigureUploadKindNormalizesOnlyExactWebP(t *testing.T) {
	s := NewService(nil, nil, 1024, time.Minute)
	in := PresignInput{Kind: media.UploadKind("question_draft_figure"), QuestionCode: "CHEM26-Q1", MimeType: "image/webp", SHA256: strings.Repeat("a", 64), SizeBytes: 25}
	norm, ext, err := s.normalizePresign(in)
	if err != nil {
		t.Fatal(err)
	}
	if key := objectKey(norm.Kind, norm.QuestionCode, norm.SHA256, ext); !media.IsPrivateObjectKey(key) {
		t.Fatalf("draft key not private: %s", key)
	}
	in.MimeType = "image/png"
	if _, _, err := s.normalizePresign(in); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("draft path should allow only the exact reviewed WebP: %v", err)
	}
}
