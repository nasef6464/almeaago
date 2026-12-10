package application

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type mediaPresignerStub struct {
	calls int
	last  string
}

func (m *mediaPresignerStub) PresignGet(_ context.Context, assetID string, _ time.Duration) (string, error) {
	m.calls++
	m.last = assetID
	return "https://r2.signed.invalid/" + assetID, nil
}

type courseMediaRepoStub struct {
	repoStub
	course content.LearnerCourse
	lesson content.LearnerLessonDetail
}

func (r *courseMediaRepoStub) GetLearnerCourse(context.Context, string) (content.LearnerCourse, error) {
	return r.course, nil
}

func (r *courseMediaRepoStub) GetLearnerCourseLesson(context.Context, string, string) (content.LearnerLessonDetail, error) {
	return r.lesson, nil
}

type courseMediaAccessStub struct {
	courseAccessStub
	allow bool
}

func (a *courseMediaAccessStub) CheckCourseAccess(context.Context, string, string) (bool, bool, string, error) {
	return a.allow, true, "", nil
}

func TestCourseUploadedVideoAndPrivateFilesRespectAuthorization(t *testing.T) {
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	pres, _ := json.Marshal(map[string]any{
		"files": []map[string]any{
			{"id": "f1", "title": "Free", "assetId": "asset-free", "access": "free_preview"},
			{"id": "f2", "title": "Paid", "assetId": "asset-paid", "access": "enrolled_paid"},
		},
	})
	repo := &courseMediaRepoStub{
		course: content.LearnerCourse{
			Course: content.LearnerCourseSummary{ID: "course-1", Presentation: pres},
		},
		lesson: content.LearnerLessonDetail{
			LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson-1", LessonType: content.LessonVideo, IsLocked: true, IsPreview: false},
			VideoSource:          "upload",
			AssetIDs:             []string{"asset-video-1"},
		},
	}
	access := &courseMediaAccessStub{allow: false}
	presigner := &mediaPresignerStub{}
	s := NewServiceWithAuthorScope(repo, repo, access).WithMediaPresigner(presigner)

	// Unauthorized student cannot get uploaded video signed URL or paid course file.
	if _, err := s.LearnerCourseLesson(context.Background(), student, "course-1", "lesson-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for locked uploaded video, got %v", err)
	}
	if presigner.calls != 0 {
		t.Fatalf("expected 0 presign calls when unauthorized, got %d", presigner.calls)
	}
	if _, err := s.LearnerCourseFileDownloadURL(context.Background(), student, "course-1", "asset-paid"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for paid course file, got %v", err)
	}
	if url, err := s.LearnerCourseFileDownloadURL(context.Background(), student, "course-1", "asset-free"); err != nil || url != "https://r2.signed.invalid/asset-free" {
		t.Fatalf("expected signed URL for free_preview file, got url=%q err=%v", url, err)
	}

	// Enrolled student gets signed URL for uploaded video and paid file.
	access.allow = true
	gotLesson, err := s.LearnerCourseLesson(context.Background(), student, "course-1", "lesson-1")
	if err != nil || gotLesson.VideoURL != "https://r2.signed.invalid/asset-video-1" {
		t.Fatalf("expected signed video URL for enrolled student, got %+v err=%v", gotLesson, err)
	}
	if url, err := s.LearnerCourseFileDownloadURL(context.Background(), student, "course-1", "asset-paid"); err != nil || url != "https://r2.signed.invalid/asset-paid" {
		t.Fatalf("expected signed paid file URL for enrolled student, got url=%q err=%v", url, err)
	}
}

// A malformed upload association must never reach the generic signer.
func TestMalformedUploadedLessonDoesNotPresign(t *testing.T) {
	presigner := &mediaPresignerStub{}
	repo := &courseMediaRepoStub{}
	s := NewServiceWithAuthorScope(repo, repo, &courseMediaAccessStub{}).WithMediaPresigner(presigner)
	for _, tc := range []content.LearnerLessonDetail{
		{LearnerLessonSummary: content.LearnerLessonSummary{LessonType: content.LessonVideo}, VideoSource: "upload"},
		{LearnerLessonSummary: content.LearnerLessonSummary{LessonType: content.LessonVideo}, VideoSource: "upload", AssetIDs: []string{"a", "b"}},
		{LearnerLessonSummary: content.LearnerLessonSummary{LessonType: content.LessonVideo}, VideoSource: "upload", AssetIDs: []string{"a"}, VideoURL: "https://example.invalid/video"},
		{LearnerLessonSummary: content.LearnerLessonSummary{LessonType: content.LessonText}, VideoSource: "upload", AssetIDs: []string{"a"}},
	} {
		if err := s.resolveUploadedVideoURL(context.Background(), &tc); !errors.Is(err, content.ErrConflict) {
			t.Fatalf("expected conflict for malformed upload, got %v", err)
		}
	}
	if presigner.calls != 0 {
		t.Fatalf("malformed uploads called signer %d times", presigner.calls)
	}
}

type foundationVideoRepoStub struct {
	repoStub
	row content.FoundationLessonDetail
}

func (r *foundationVideoRepoStub) GetLearnerFoundationLesson(context.Context, string, string) (content.FoundationLessonDetail, error) {
	return r.row, nil
}

func TestLockedFoundationUploadRequiresScopedTeacher(t *testing.T) {
	ctx := context.Background()
	teacher := identity.User{ID: "teacher-a", Roles: []identity.Role{identity.RoleTeacher}}
	admin := identity.User{ID: "admin-a", Roles: []identity.Role{identity.RoleAdmin}}
	repo := &foundationVideoRepoStub{
		row: content.FoundationLessonDetail{
			TopicID: "topic-a", PathID: "path-a", SubjectID: "subject-a", TopicLocked: true,
			Lesson: content.LearnerLessonDetail{
				LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson-a", LessonType: content.LessonVideo},
				VideoSource:          "upload", AssetIDs: []string{"asset-a"},
			},
		},
	}
	signer := &mediaPresignerStub{}
	svc := NewServiceWithAuthorScope(repo, repo).WithMediaPresigner(signer)
	if _, err := svc.LearnerFoundationLesson(ctx, teacher, "topic-a", "lesson-a"); !errors.Is(err, ErrForbidden) || signer.calls != 0 {
		t.Fatalf("unscoped teacher must be denied before signing: %v calls=%d", err, signer.calls)
	}
	repo.canAuthor = true
	if row, err := svc.LearnerFoundationLesson(ctx, teacher, "topic-a", "lesson-a"); err != nil || row.VideoURL != "https://r2.signed.invalid/asset-a" {
		t.Fatalf("scoped teacher: %+v %v", row, err)
	}
	repo.canAuthor = false
	if _, err := svc.LearnerFoundationLesson(ctx, admin, "topic-a", "lesson-a"); err != nil || signer.calls != 2 {
		t.Fatalf("admin access: %v calls=%d", err, signer.calls)
	}
}

func TestPaidCourseDocumentRequiresScopedTeacherOrEntitlement(t *testing.T) {
	ctx := context.Background()
	teacher := identity.User{ID: "teacher-a", Roles: []identity.Role{identity.RoleTeacher}}
	repo := &courseMediaRepoStub{
		course: content.LearnerCourse{
			PathID: "path-a", SubjectID: "subject-a",
			Course: content.LearnerCourseSummary{ID: "course-a", Presentation: json.RawMessage(`{"files":[{"assetId":"paid","access":"enrolled_paid"},{"assetId":"free","access":"free_preview"}]}`)},
		},
	}
	access := &courseMediaAccessStub{}
	signer := &mediaPresignerStub{}
	svc := NewServiceWithAuthorScope(repo, repo, access).WithMediaPresigner(signer)
	if _, err := svc.LearnerCourseFileDownloadURL(ctx, teacher, "course-a", "paid"); !errors.Is(err, ErrForbidden) || signer.calls != 0 {
		t.Fatalf("unscoped teacher must not sign paid file: %v calls=%d", err, signer.calls)
	}
	if _, err := svc.LearnerCourseFileDownloadURL(ctx, teacher, "course-a", "free"); err != nil {
		t.Fatalf("free preview should remain accessible: %v", err)
	}
	repo.canAuthor = true
	if _, err := svc.LearnerCourseFileDownloadURL(ctx, teacher, "course-a", "paid"); err != nil {
		t.Fatalf("scoped teacher: %v", err)
	}
	repo.canAuthor = false
	access.allow = true
	if _, err := svc.LearnerCourseFileDownloadURL(ctx, teacher, "course-a", "paid"); err != nil || signer.calls != 3 {
		t.Fatalf("entitled teacher: %v calls=%d", err, signer.calls)
	}
}

// Public course viewing must not grant private document downloads or progress.
func TestGuestUploadedCourseVideoPreservesPublicReadAndPrivateFileBoundary(t *testing.T) {
	ctx := context.Background()
	guest := identity.User{}
	for _, tc := range []struct {
		name    string
		allowed bool
		preview bool
		want    bool
	}{
		{"free course", true, false, true},
		{"paid ordinary", false, false, false},
		{"paid preview", false, true, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &courseMediaRepoStub{
				course: content.LearnerCourse{
					Course: content.LearnerCourseSummary{ID: "course-a", Presentation: json.RawMessage(`{"files":[{"assetId":"doc","access":"free_preview"}]}`)},
				},
				lesson: content.LearnerLessonDetail{
					LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson-a", LessonType: content.LessonVideo, IsPreview: tc.preview},
					VideoSource:          "upload",
					AssetIDs:             []string{"video"},
				},
			}
			access := publicCourseAccessStub{publicAllowed: tc.allowed, publicConfigured: true, publicReason: "free_product"}
			signer := &mediaPresignerStub{}
			svc := NewServiceWithAuthorScope(repo, repo, access).WithMediaPresigner(signer)
			detail, err := svc.LearnerCourseLesson(ctx, guest, "course-a", "lesson-a")
			if tc.want {
				if err != nil || detail.VideoURL != "https://r2.signed.invalid/video" || signer.calls != 1 {
					t.Fatalf("public video denied: %+v err=%v calls=%d", detail, err, signer.calls)
				}
			} else if !errors.Is(err, ErrForbidden) || detail.VideoURL != "" || signer.calls != 0 {
				t.Fatalf("paid video leaked: %+v err=%v calls=%d", detail, err, signer.calls)
			}
			calls := signer.calls
			if url, err := svc.LearnerCourseFileDownloadURL(ctx, guest, "course-a", "doc"); !errors.Is(err, ErrForbidden) || url != "" || signer.calls != calls {
				t.Fatalf("guest private document signed: %q %v", url, err)
			}
			if ok, _, _, err := svc.ResolveCourseLessonProgressTarget(ctx, guest, "course-a", "lesson-a"); ok || err != nil || signer.calls != calls {
				t.Fatalf("guest progress granted: %v %v", ok, err)
			}
		})
	}
}
