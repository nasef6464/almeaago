package application

import (
	"context"
	"errors"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type commerceAccessRepo struct {
	repoStub
	course content.LearnerCourse
	lesson content.LearnerLessonDetail
}

func (r *commerceAccessRepo) GetLearnerCourse(context.Context, string) (content.LearnerCourse, error) {
	return r.course, nil
}
func (r *commerceAccessRepo) GetLearnerCourseLesson(context.Context, string, string) (content.LearnerLessonDetail, error) {
	return r.lesson, nil
}

type courseAccessStub struct {
	allowed, configured bool
	reason              string
}

func (a courseAccessStub) CheckCourseAccess(context.Context, string, string) (bool, bool, string, error) {
	return a.allowed, a.configured, a.reason, nil
}

func TestLearnerCourseMarksOnlyNonPreviewLessonsCommerceLocked(t *testing.T) {
	repo := &commerceAccessRepo{course: content.LearnerCourse{Course: content.LearnerCourseSummary{ID: "course-1"}, Modules: []content.LearnerCourseModule{{Lessons: []content.LearnerLessonSummary{{ID: "preview", IsPreview: true}, {ID: "paid"}}}}}}
	s := NewServiceWithAuthorScope(repo, repo, courseAccessStub{allowed: false, configured: true, reason: "paid_required"})
	row, err := s.LearnerCourse(context.Background(), identity.User{ID: "student-1"}, "course-1")
	if err != nil {
		t.Fatal(err)
	}
	if row.Modules[0].Lessons[0].CommerceLocked {
		t.Fatal("preview must remain accessible")
	}
	if !row.Modules[0].Lessons[1].CommerceLocked {
		t.Fatal("paid lesson must be commerce locked")
	}
	if row.AccessAllowed || !row.AccessConfigured || row.AccessReason != "paid_required" {
		t.Fatalf("unexpected access projection %#v", row)
	}
}

func TestLearnerCourseLessonEnforcesCommerceButKeepsPreview(t *testing.T) {
	actor := identity.User{ID: "student-1"}
	repo := &commerceAccessRepo{lesson: content.LearnerLessonDetail{LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson-1"}}}
	s := NewServiceWithAuthorScope(repo, repo, courseAccessStub{allowed: false, configured: true, reason: "paid_required"})
	if _, err := s.LearnerCourseLesson(context.Background(), actor, "course-1", "lesson-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected commerce forbidden, got %v", err)
	}
	repo.lesson.IsPreview = true
	if _, err := s.LearnerCourseLesson(context.Background(), actor, "course-1", "lesson-1"); err != nil {
		t.Fatalf("preview should bypass paid grant: %v", err)
	}
}

type publicCourseAccessStub struct {
	courseAccessStub
	publicAllowed, publicConfigured bool
	publicReason                    string
}

func (a publicCourseAccessStub) CheckPublicCourseAccess(context.Context, string) (bool, bool, string, error) {
	return a.publicAllowed, a.publicConfigured, a.publicReason, nil
}

func TestGuestCourseReadUsesPublicCommerceAndNeverGrantsProgress(t *testing.T) {
	ctx := context.Background()
	for _, tc := range []struct {
		name                      string
		allowed, configured, want bool
		reason                    string
	}{
		{"free", true, true, true, "free_product"},
		{"paid", false, true, false, "paid_required"},
		{"unconfigured", false, false, false, "commerce_unconfigured"},
		{"unexpected grant", true, true, false, "school_entitlement"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &commerceAccessRepo{
				course: content.LearnerCourse{Course: content.LearnerCourseSummary{ID: "course-1"}, Modules: []content.LearnerCourseModule{{Lessons: []content.LearnerLessonSummary{{ID: "preview", IsPreview: true}, {ID: "ordinary"}}}}},
				lesson: content.LearnerLessonDetail{LearnerLessonSummary: content.LearnerLessonSummary{ID: "ordinary"}, VideoURL: "https://example.test/video"},
			}
			s := NewServiceWithAuthorScope(repo, repo, publicCourseAccessStub{courseAccessStub: courseAccessStub{allowed: true, configured: true, reason: "account_entitlement"}, publicAllowed: tc.allowed, publicConfigured: tc.configured, publicReason: tc.reason})
			guest := identity.User{}
			row, err := s.LearnerCourse(ctx, guest, "course-1")
			if err != nil || row.AccessAllowed != tc.want || row.Modules[0].Lessons[0].CommerceLocked || row.Modules[0].Lessons[1].CommerceLocked == tc.want {
				t.Fatalf("unexpected guest projection: %+v, %v", row, err)
			}
			detail, err := s.LearnerCourseLesson(ctx, guest, "course-1", "ordinary")
			if tc.want {
				if err != nil || detail.VideoURL == "" {
					t.Fatalf("free lesson denied: %v", err)
				}
			} else if !errors.Is(err, ErrForbidden) || detail.VideoURL != "" {
				t.Fatalf("restricted lesson leaked: %+v, %v", detail, err)
			}
			repo.lesson.IsPreview = true
			if _, err := s.LearnerCourseLesson(ctx, guest, "course-1", "preview"); err != nil {
				t.Fatalf("preview denied: %v", err)
			}
			if ok, _, _, err := s.ResolveCourseLessonProgressTarget(ctx, guest, "course-1", "preview"); ok || err != nil {
				t.Fatalf("guest progress granted: %v %v", ok, err)
			}
		})
	}
}
