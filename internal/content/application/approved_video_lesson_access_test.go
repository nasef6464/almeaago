package application

import (
	"context"
	"errors"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// An approved, published video lesson locked by subscription must appear
// unlocked and open for an entitled student, and must stay closed (with no
// video URL) for a student without entitlement.
func TestApprovedLockedVideoLessonOpensOnlyForEntitledStudent(t *testing.T) {
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	lockedVideo := content.LearnerLessonSummary{
		ID: "lesson-video", Title: "Approved video", LessonType: content.LessonVideo, IsLocked: true,
	}
	newRepo := func() *commerceAccessRepo {
		return &commerceAccessRepo{
			course: content.LearnerCourse{
				Course:  content.LearnerCourseSummary{ID: "course-1"},
				Modules: []content.LearnerCourseModule{{ID: "module-1", Lessons: []content.LearnerLessonSummary{lockedVideo}}},
			},
			lesson: content.LearnerLessonDetail{
				LearnerLessonSummary: lockedVideo,
				VideoURL:             "https://example.test/approved-video",
				VideoSource:          "youtube",
			},
		}
	}

	entitled := NewServiceWithAuthorScope(newRepo(), newRepo(), courseAccessStub{allowed: true, configured: true, reason: "user_entitlement"})
	course, err := entitled.LearnerCourse(context.Background(), student, "course-1")
	if err != nil {
		t.Fatal(err)
	}
	summary := course.Modules[0].Lessons[0]
	if summary.IsLocked || summary.CommerceLocked {
		t.Fatalf("entitled student must see the approved video lesson unlocked: %+v", summary)
	}
	detail, err := entitled.LearnerCourseLesson(context.Background(), student, "course-1", "lesson-video")
	if err != nil {
		t.Fatalf("entitled student must open the approved video lesson: %v", err)
	}
	if detail.VideoURL == "" || detail.IsLocked || detail.CommerceLocked {
		t.Fatalf("opened lesson must carry its video URL unlocked: %+v", detail)
	}
	if ok, lessonType, _, err := entitled.ResolveCourseLessonProgressTarget(context.Background(), student, "course-1", "lesson-video"); err != nil || !ok || lessonType != string(content.LessonVideo) {
		t.Fatalf("entitled progress target must resolve: ok=%v type=%q err=%v", ok, lessonType, err)
	}

	unentitled := NewServiceWithAuthorScope(newRepo(), newRepo(), courseAccessStub{allowed: false, configured: true, reason: "paid_required"})
	course, err = unentitled.LearnerCourse(context.Background(), student, "course-1")
	if err != nil {
		t.Fatal(err)
	}
	if summary := course.Modules[0].Lessons[0]; !summary.CommerceLocked {
		t.Fatalf("unentitled student must see the lesson commerce-locked: %+v", summary)
	}
	detail, err = unentitled.LearnerCourseLesson(context.Background(), student, "course-1", "lesson-video")
	if !errors.Is(err, ErrForbidden) || detail.VideoURL != "" {
		t.Fatalf("unentitled student must not receive the video URL: %+v err=%v", detail, err)
	}
}
