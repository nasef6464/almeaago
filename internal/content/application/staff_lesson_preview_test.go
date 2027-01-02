package application

import (
	"context"
	"errors"
	"testing"
	"time"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type staffLessonRepoStub struct {
	repoStub
	lesson content.Lesson
}

func (r *staffLessonRepoStub) GetLesson(context.Context, string) (content.Lesson, error) {
	return r.lesson, nil
}

type failingPresigner struct{ calls int }

func (p *failingPresigner) PresignGet(context.Context, string, time.Duration) (string, error) {
	p.calls++
	return "", errors.New("signer unavailable")
}

// Reopening an uploaded-video lesson in the editor must restore a playable
// preview. The canonical VideoURL stays empty (writes reject upload+URL), so
// the signed URL travels in PreviewVideoURL only, after staff authorization.
func TestStaffLessonUploadedVideoPreviewURL(t *testing.T) {
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	repo := &staffLessonRepoStub{lesson: content.Lesson{
		ID: "lesson-1", PathID: "path-1", SubjectID: "subject-1",
		LessonType: content.LessonVideo, VideoSource: "upload",
		AssetIDs: []string{"asset-video-1"},
	}}
	presigner := &mediaPresignerStub{}
	s := NewServiceWithAuthorScope(repo, repo).WithMediaPresigner(presigner)

	row, err := s.StaffLesson(context.Background(), admin, "lesson-1")
	if err != nil {
		t.Fatalf("staff lesson: %v", err)
	}
	if row.VideoURL != "" {
		t.Fatalf("canonical VideoURL must stay empty for upload, got %q", row.VideoURL)
	}
	if row.PreviewVideoURL != "https://r2.signed.invalid/asset-video-1" {
		t.Fatalf("expected signed preview URL on reopen, got %q", row.PreviewVideoURL)
	}

	// Unauthorized actors never trigger signing.
	if _, err := s.StaffLesson(context.Background(), student, "lesson-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for student, got %v", err)
	}
	if presigner.calls != 1 {
		t.Fatalf("expected exactly one presign call, got %d", presigner.calls)
	}

	// External lessons need no signing and keep their URL canonical.
	repo.lesson.VideoSource = "youtube"
	repo.lesson.VideoURL = "https://youtu.be/example"
	repo.lesson.AssetIDs = nil
	row, err = s.StaffLesson(context.Background(), admin, "lesson-1")
	if err != nil || row.PreviewVideoURL != "" || row.VideoURL != "https://youtu.be/example" {
		t.Fatalf("external lesson changed: %+v err=%v", row, err)
	}
	if presigner.calls != 1 {
		t.Fatalf("external lesson must not presign, calls=%d", presigner.calls)
	}
}

// Preview signing is best-effort: a signer outage must not block reopening
// or editing the lesson (placement also reads through StaffLesson).
func TestStaffLessonPreviewSigningFailureDoesNotBlockEditor(t *testing.T) {
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	repo := &staffLessonRepoStub{lesson: content.Lesson{
		ID: "lesson-1", LessonType: content.LessonVideo, VideoSource: "upload",
		AssetIDs: []string{"asset-video-1"},
	}}
	s := NewServiceWithAuthorScope(repo, repo).WithMediaPresigner(&failingPresigner{})
	row, err := s.StaffLesson(context.Background(), admin, "lesson-1")
	if err != nil {
		t.Fatalf("signer failure blocked staff lesson: %v", err)
	}
	if row.PreviewVideoURL != "" || row.VideoURL != "" {
		t.Fatalf("expected empty preview/canonical URLs, got %+v", row)
	}

	// No presigner configured at all: same non-blocking behaviour.
	s = NewServiceWithAuthorScope(repo, repo)
	if _, err := s.StaffLesson(context.Background(), admin, "lesson-1"); err != nil {
		t.Fatalf("missing presigner blocked staff lesson: %v", err)
	}

	// Malformed upload association never reaches the signer.
	presigner := &mediaPresignerStub{}
	repo.lesson.AssetIDs = []string{"a", "b"}
	s = NewServiceWithAuthorScope(repo, repo).WithMediaPresigner(presigner)
	row, err = s.StaffLesson(context.Background(), admin, "lesson-1")
	if err != nil || row.PreviewVideoURL != "" || presigner.calls != 0 {
		t.Fatalf("malformed upload preview: row=%+v err=%v calls=%d", row, err, presigner.calls)
	}
}
