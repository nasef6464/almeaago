package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
)

type stubAuthority struct{ out org.ParentAuthority }

func (s stubAuthority) ParentAuthority(context.Context, identity.User) (org.ParentAuthority, error) {
	return s.out, nil
}

type stubStudents struct {
	items []identity.ParentStudentProfile
}

func (s stubStudents) ParentStudentProfiles(context.Context, []string) ([]identity.ParentStudentProfile, error) {
	return s.items, nil
}

type stubAssess struct{}

func (stubAssess) ParentStudentAssessmentSnapshots(context.Context, []string, time.Time, time.Time, int) (map[string]assessment.ParentStudentAssessmentSnapshot, error) {
	return map[string]assessment.ParentStudentAssessmentSnapshot{
		"child-1": {WeeklyAssessmentCount: 2, WeeklyAverageScore: 84, WeeklyStudySeconds: 600},
	}, nil
}
func (stubAssess) ParentStudentResults(context.Context, string, int, int) (assessment.ParentResultPage, error) {
	return assessment.ParentResultPage{}, nil
}

type stubLearning struct{}

func (stubLearning) ParentStudentLearningSnapshots(context.Context, []string, int) (map[string]learning.ParentStudentLearningSnapshot, error) {
	return map[string]learning.ParentStudentLearningSnapshot{
		"child-1": {WeakSkills: []learning.ParentWeakSkill{{SkillID: "sk-1", SkillName: "الكسور", Mastery: 55, RecommendedAction: "حل 5 تدريبات"}}},
	}, nil
}

type stubApprovals struct {
	readErr, writeErr error
	items             []parents.PaymentApproval
	targetChild       string
	targetStatus      string
	targetParent      string
	targetRev         int
	decided           string
}

func (s *stubApprovals) ListPendingApprovals(context.Context, []string) ([]parents.PaymentApproval, error) {
	return s.items, nil
}
func (s *stubApprovals) GetApprovalTarget(context.Context, string) (string, string, string, int, error) {
	if s.readErr != nil {
		return "", "", "", 0, s.readErr
	}
	if s.targetChild == "" {
		return "", "", "", 0, ErrNotFound
	}
	return s.targetChild, s.targetStatus, s.targetParent, s.targetRev, nil
}
func (s *stubApprovals) DecideApproval(_ context.Context, id, _, decision string, rev int) (parents.PaymentApproval, error) {
	if s.writeErr != nil {
		return parents.PaymentApproval{}, s.writeErr
	}
	s.decided = decision
	return parents.PaymentApproval{ID: id, StudentID: s.targetChild, ParentApprovalStatus: decision, Revision: rev + 1}, nil
}

type stubLinks struct{ revokedStudent string }

func (s *stubLinks) RevokeStudentLink(_ context.Context, _, studentID string, undoUntil time.Time) (time.Time, error) {
	s.revokedStudent = studentID
	return undoUntil.Add(-UnlinkUndoWindow), nil
}
func (s *stubLinks) RestoreStudentLink(context.Context, string, string) error { return nil }
func (s *stubLinks) RecentlyUnlinkedStudents(context.Context, string) ([]parents.RecentlyUnlinkedStudent, error) {
	return nil, nil
}

type stubSender struct {
	called bool
	title  string
	body   string
	titles []string
	bodies []string
}

func (s *stubSender) SendParentWeeklySummary(_ context.Context, _, _, title, body string) (string, int, int, error) {
	s.called = true
	s.title = title
	s.body = body
	s.titles = append(s.titles, title)
	s.bodies = append(s.bodies, body)
	return "camp-1", 1, 1, nil
}

type weeklyAssess struct{ stubAssess }

func (weeklyAssess) ParentStudentAssessmentSnapshots(context.Context, []string, time.Time, time.Time, int) (map[string]assessment.ParentStudentAssessmentSnapshot, error) {
	return map[string]assessment.ParentStudentAssessmentSnapshot{
		"taken": {WeeklyAssessmentCount: 1, WeeklyAverageScore: 0},
	}, nil
}

func TestWeeklyNotificationDistinguishesNoMeasurementFromZero(t *testing.T) {
	sender := &stubSender{}
	svc := NewService(
		stubAuthority{out: org.ParentAuthority{Relationships: []org.ParentStudentRelationship{
			{ID: "a", ParentID: "p", StudentID: "idle", Status: "active"},
			{ID: "b", ParentID: "p", StudentID: "taken", Status: "active"},
		}}},
		stubStudents{items: []identity.ParentStudentProfile{{ID: "idle", Name: "سارة"}, {ID: "taken", Name: "أحمد"}}},
		weeklyAssess{}, stubLearning{},
	).WithExtras(nil, nil, sender).WithWeeklyReportOperationStore(&memoryOperationStore{})
	_, err := svc.SendWeeklyReport(context.Background(), identity.User{ID: "p", Roles: []identity.Role{identity.RoleParent}}, "018f0000-0000-7000-b000-0000000000c1")
	if err != nil || !strings.Contains(sender.body, "سارة: لا قياس هذا الأسبوع") || !strings.Contains(sender.body, "أحمد: 1 اختبار (متوسط 0%)") {
		t.Fatalf("weekly report: %q, err=%v", sender.body, err)
	}
}

func TestParentM3Actions(t *testing.T) {
	parentActor := identity.User{ID: "parent-1", Roles: []identity.Role{identity.RoleParent}}
	studentActor := identity.User{ID: "child-1", Roles: []identity.Role{identity.RoleStudent}}

	approvals := &stubApprovals{
		items:        []parents.PaymentApproval{{ID: "req-1", StudentID: "child-1", ProductName: "دورة التأسيس", FinalAmountMinor: 15000, Currency: "SAR", Status: "pending", ParentApprovalStatus: "pending", Revision: 1}},
		targetChild:  "child-1",
		targetStatus: "pending",
		targetParent: "pending",
		targetRev:    1,
	}
	links := &stubLinks{}
	sender := &stubSender{}

	svc := NewService(
		stubAuthority{out: org.ParentAuthority{Relationships: []org.ParentStudentRelationship{{ID: "rel-1", ParentID: "parent-1", StudentID: "child-1", Status: "active"}}}},
		stubStudents{items: []identity.ParentStudentProfile{{ID: "child-1", Name: "سارة"}}},
		stubAssess{},
		stubLearning{},
	).WithExtras(approvals, links, sender).WithWeeklyReportOperationStore(&memoryOperationStore{})

	// 1. Weekly report send
	res, err := svc.SendWeeklyReport(context.Background(), parentActor, "018f0000-0000-7000-b000-0000000000c2")
	if err != nil || !res.OK || !sender.called || res.StudentsReported != 1 {
		t.Fatalf("expected weekly report send success, got res=%+v err=%v", res, err)
	}
	if _, err := svc.SendWeeklyReport(context.Background(), studentActor, "018f0000-0000-7000-b000-0000000000c3"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for student, got %v", err)
	}

	// 2. Approvals list + decide + out-of-scope rejection
	list, err := svc.Approvals(context.Background(), parentActor)
	if err != nil || len(list) != 1 {
		t.Fatalf("expected 1 pending approval, got %v err=%v", list, err)
	}
	out, err := svc.DecideApproval(context.Background(), parentActor, "req-1", "approved", 1)
	if err != nil || out.ParentApprovalStatus != "approved" || approvals.decided != "approved" {
		t.Fatalf("expected approval success, got %+v err=%v", out, err)
	}
	for _, cause := range []error{errors.New("database offline"), ErrConflict, ErrForbidden} {
		approvals.writeErr = cause
		if _, err := svc.DecideApproval(context.Background(), parentActor, "req-1", "rejected", 1); !errors.Is(err, cause) {
			t.Errorf("write error = %v, want %v", err, cause)
		}
	}
	approvals.writeErr = nil
	for _, cause := range []error{errors.New("read timeout"), ErrNotFound} {
		approvals.readErr = cause
		if _, err := svc.DecideApproval(context.Background(), parentActor, "req-1", "approved", 1); !errors.Is(err, cause) {
			t.Errorf("read error = %v, want %v", err, cause)
		}
	}
	approvals.readErr = nil
	approvals.targetChild = "other-child"
	if _, err := svc.DecideApproval(context.Background(), parentActor, "req-2", "approved", 1); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for unlinked child approval, got %v", err)
	}

	// 3. Self-link fail closed + unlink active child
	if err := svc.LinkStudentFailClosed(context.Background(), parentActor); !errors.Is(err, ErrSelfLinkRequiresVerification) {
		t.Fatalf("expected ErrSelfLinkRequiresVerification, got %v", err)
	}
	if _, err := svc.UnlinkStudent(context.Background(), parentActor, "other-child", "سارة"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden unlinking non-child, got %v", err)
	}
	unlinkOut, err := svc.UnlinkStudent(context.Background(), parentActor, "child-1", "سارة")
	if err != nil || links.revokedStudent != "child-1" || unlinkOut.StudentID != "child-1" {
		t.Fatalf("expected unlink success, got %+v err=%v", unlinkOut, err)
	}

	// 4. Parent with 0 linked children cannot send weekly report
	emptySvc := NewService(stubAuthority{}, stubStudents{}, stubAssess{}, stubLearning{}).WithExtras(approvals, links, sender).WithWeeklyReportOperationStore(&memoryOperationStore{})
	if _, err := emptySvc.SendWeeklyReport(context.Background(), parentActor, "018f0000-0000-7000-b000-0000000000c4"); !errors.Is(err, ErrNoLinkedChildren) {
		t.Fatalf("expected ErrNoLinkedChildren, got %v", err)
	}
}

func TestSendWeeklyReportIncludesMoreThanFiftyChildrenWithinBodyLimit(t *testing.T) {
	authority, profiles := manyChildren(55)
	sender := &stubSender{}
	svc := NewService(authorityStub{value: authority}, &studentDirectoryStub{rows: profiles}, &assessmentReaderStub{}, &learningReaderStub{}).
		WithExtras(nil, nil, sender).WithWeeklyReportOperationStore(&memoryOperationStore{})
	res, err := svc.SendWeeklyReport(context.Background(), parentActor(), "018f0000-0000-7000-b000-0000000000c5")
	if err != nil {
		t.Fatal(err)
	}
	if res.StudentsReported != 55 {
		t.Fatalf("studentsReported=%d, want all 55 children actually included", res.StudentsReported)
	}
	joined := strings.Join(sender.bodies, "\n")
	for i := 1; i <= 55; i++ {
		name := fmt.Sprintf("child-%02d:", i)
		if strings.Count(joined, name) != 1 {
			t.Fatalf("child %d appears %d times in sent bodies: %q", i, strings.Count(joined, name), joined)
		}
	}
	for _, body := range sender.bodies {
		if len([]rune(body)) > 480 {
			t.Fatalf("sent body exceeds 480 runes: %d", len([]rune(body)))
		}
	}
	if len(sender.bodies) < 2 {
		t.Fatalf("55 children must be split across bounded notifications, got %d", len(sender.bodies))
	}
	if res.Created != len(sender.bodies) {
		t.Fatalf("created=%d, want one created notification per part (%d)", res.Created, len(sender.bodies))
	}
}

func TestSendWeeklyReportBoundsOneOverlongChildLineExplicitly(t *testing.T) {
	authority, profiles := manyChildren(1)
	profiles[0].Name = strings.Repeat("طويل", 200)
	sender := &stubSender{}
	svc := NewService(authorityStub{value: authority}, &studentDirectoryStub{rows: profiles}, &assessmentReaderStub{}, &learningReaderStub{}).
		WithExtras(nil, nil, sender).WithWeeklyReportOperationStore(&memoryOperationStore{})
	res, err := svc.SendWeeklyReport(context.Background(), parentActor(), "018f0000-0000-7000-b000-0000000000c5")
	if err != nil || res.StudentsReported != 1 || len(sender.bodies) != 1 {
		t.Fatalf("overlong line send: res=%+v bodies=%d err=%v", res, len(sender.bodies), err)
	}
	if len([]rune(sender.body)) > 480 || !strings.HasSuffix(sender.body, "...") {
		t.Fatalf("overlong line must be bounded with an explicit ellipsis: %d runes", len([]rune(sender.body)))
	}
}
