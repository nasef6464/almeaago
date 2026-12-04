package application

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

type authorityStub struct{ value org.ParentAuthority }

func (s authorityStub) ParentAuthority(context.Context, identity.User) (org.ParentAuthority, error) {
	return s.value, nil
}

type studentDirectoryStub struct {
	ids  []string
	rows []identity.ParentStudentProfile
}

func (s *studentDirectoryStub) ParentStudentProfiles(_ context.Context, ids []string) ([]identity.ParentStudentProfile, error) {
	s.ids = append([]string(nil), ids...)
	return append([]identity.ParentStudentProfile(nil), s.rows...), nil
}

type assessmentReaderStub struct {
	snapshotIDs []string
	resultCalls int
	snapshots   map[string]assessment.ParentStudentAssessmentSnapshot
	results     assessment.ParentResultPage
}

func (s *assessmentReaderStub) ParentStudentAssessmentSnapshots(_ context.Context, ids []string, _ time.Time, _ int) (map[string]assessment.ParentStudentAssessmentSnapshot, error) {
	s.snapshotIDs = append([]string(nil), ids...)
	return s.snapshots, nil
}

func (s *assessmentReaderStub) ParentStudentResults(context.Context, string, int, int) (assessment.ParentResultPage, error) {
	s.resultCalls++
	return s.results, nil
}

type learningReaderStub struct {
	ids        []string
	snapshots  map[string]learning.ParentStudentLearningSnapshot
	supportIDs []string
	parentID   string
	support    map[string]learning.ParentSchoolSupport
	supportErr error
}

func (s *learningReaderStub) ParentStudentLearningSnapshots(_ context.Context, ids []string, _ int) (map[string]learning.ParentStudentLearningSnapshot, error) {
	s.ids = append([]string(nil), ids...)
	return s.snapshots, nil
}

func (s *learningReaderStub) ParentSchoolSupportSummaries(_ context.Context, parentID string, studentIDs []string) (map[string]learning.ParentSchoolSupport, error) {
	s.parentID = parentID
	s.supportIDs = studentIDs
	return s.support, s.supportErr
}

func parentActor() identity.User {
	return identity.User{ID: "parent-1", Roles: []identity.Role{identity.RoleParent}}
}

func TestDashboardUsesCanonicalAuthorityAndBoundedReaders(t *testing.T) {
	students := &studentDirectoryStub{rows: []identity.ParentStudentProfile{{ID: "student-1", Name: "سارة"}}}
	assess := &assessmentReaderStub{snapshots: map[string]assessment.ParentStudentAssessmentSnapshot{
		"student-1": {
			StudentID: "student-1", WeeklyAssessmentCount: 2, WeeklyAverageScore: 81.5, WeeklyStudySeconds: 601,
			RecentResults: []assessment.ParentResultSummary{{AttemptID: "attempt-1", Title: "اختبار", Score: 82}},
		},
	}}
	learningReader := &learningReaderStub{snapshots: map[string]learning.ParentStudentLearningSnapshot{
		"student-1": {StudentID: "student-1", WeakSkills: []learning.ParentWeakSkill{{
			SkillID: "skill-1", SkillName: "النسب", Mastery: 42, RecommendedAction: "خطة علاج عاجلة",
		}}},
	}, support: map[string]learning.ParentSchoolSupport{
		"student-1": {SkillName: "النسب", Status: "active"},
	}}
	service := NewService(authorityStub{value: org.ParentAuthority{Relationships: []org.ParentStudentRelationship{
		{ID: "r1", StudentID: "student-1", SchoolID: "school-a", Status: "active"},
		{ID: "r2", StudentID: "student-1", SchoolID: "school-b", Status: "active"},
		{ID: "r3", StudentID: "student-2", SchoolID: "school-a", Status: "active"},
		{ID: "r4", StudentID: "student-3", Status: "revoked"},
	}}}, students, assess, learningReader)
	service.now = func() time.Time { return time.Date(2026, 9, 26, 12, 0, 0, 0, time.UTC) }

	out, err := service.Dashboard(context.Background(), parentActor(), 1, 1)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(students.ids, []string{"student-1"}) || !reflect.DeepEqual(assess.snapshotIDs, []string{"student-1"}) ||
		!reflect.DeepEqual(learningReader.ids, []string{"student-1"}) {
		t.Fatalf("foreign readers received ids outside selected canonical authority: students=%v assessment=%v learning=%v", students.ids, assess.snapshotIDs, learningReader.ids)
	}
	if out.Summary.TotalChildren != 2 || !out.HasMore || len(out.Children) != 1 {
		t.Fatalf("unexpected pagination/authority projection: %#v", out)
	}
	child := out.Children[0]
	if child.StudentID != "student-1" || child.Name != "سارة" || child.WeeklyStudyMinutes != 10 ||
		child.NextAction != "خطة علاج عاجلة" || len(child.SchoolIDs) != 2 {
		t.Fatalf("unexpected child summary: %#v", child)
	}
	if learningReader.parentID != "parent-1" || !reflect.DeepEqual(learningReader.supportIDs, []string{"student-1"}) ||
		child.SchoolSupport == nil || child.SchoolSupport.SkillName != "النسب" {
		t.Fatalf("school support scope/summary mismatch: reader=%+v child=%+v", learningReader, child)
	}
}

func TestResultsRejectsUnlinkedStudentBeforeAssessmentRead(t *testing.T) {
	assess := &assessmentReaderStub{}
	service := NewService(authorityStub{value: org.ParentAuthority{Relationships: []org.ParentStudentRelationship{
		{ID: "r1", StudentID: "student-1", Status: "active"},
	}}}, &studentDirectoryStub{}, assess, &learningReaderStub{})

	_, err := service.Results(context.Background(), parentActor(), "student-other", 1, 20)
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
	if assess.resultCalls != 0 {
		t.Fatalf("assessment reader was called for unlinked student")
	}
}

func TestParentDashboardPreservesOtherDataIfSchoolSupportIsUnavailable(t *testing.T) {
	students := &studentDirectoryStub{rows: []identity.ParentStudentProfile{{ID: "school-child"}, {ID: "global-child"}}}
	reader := &learningReaderStub{supportErr: errors.New("school support unavailable")}
	auth := authorityStub{value: org.ParentAuthority{Relationships: []org.ParentStudentRelationship{
		{StudentID: "school-child", SchoolID: "school-1", Status: "active"},
		{StudentID: "global-child", Status: "active"},
	}}}
	service := NewService(auth, students, &assessmentReaderStub{}, reader)
	out, err := service.Dashboard(context.Background(), parentActor(), 1, 20)
	if err != nil || !out.SchoolSupportUnavailable || len(out.Children) != 2 ||
		!reflect.DeepEqual(reader.supportIDs, []string{"school-child"}) {
		t.Fatalf("optional school support read impaired dashboard: %+v reader=%+v error=%v", out, reader, err)
	}
}

func TestDashboardRequiresParentRole(t *testing.T) {
	service := NewService(authorityStub{}, &studentDirectoryStub{}, &assessmentReaderStub{}, &learningReaderStub{})
	_, err := service.Dashboard(context.Background(), identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}, 1, 20)
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected parent-only guard, got %v", err)
	}
}

func TestWeeklyReportIsReadOnlySevenDayProjection(t *testing.T) {
	students := &studentDirectoryStub{rows: []identity.ParentStudentProfile{{ID: "student-1", Name: "أحمد"}}}
	assess := &assessmentReaderStub{snapshots: map[string]assessment.ParentStudentAssessmentSnapshot{
		"student-1": {StudentID: "student-1", WeeklyAssessmentCount: 1, WeeklyAverageScore: 73, WeeklyStudySeconds: 420},
	}}
	learningReader := &learningReaderStub{snapshots: map[string]learning.ParentStudentLearningSnapshot{
		"student-1": {StudentID: "student-1", WeakSkills: []learning.ParentWeakSkill{{SkillID: "skill-1", SkillName: "الجبر", Mastery: 60, RecommendedAction: "إضافة تدريب قصير"}}},
	}}
	service := NewService(authorityStub{value: org.ParentAuthority{Relationships: []org.ParentStudentRelationship{
		{ID: "r1", StudentID: "student-1", Status: "active"},
	}}}, students, assess, learningReader)
	now := time.Date(2026, 9, 26, 15, 30, 0, 0, time.UTC)
	service.now = func() time.Time { return now }

	out, err := service.WeeklyReport(context.Background(), parentActor(), 1, 20)
	if err != nil {
		t.Fatal(err)
	}
	if !out.PeriodEnd.Equal(now) || out.PeriodEnd.Sub(out.PeriodStart) != 7*24*time.Hour {
		t.Fatalf("unexpected report period: %v -> %v", out.PeriodStart, out.PeriodEnd)
	}
	if len(out.Children) != 1 || out.Children[0].StudyMinutes != 7 || out.Children[0].NextAction != "إضافة تدريب قصير" {
		t.Fatalf("unexpected weekly report: %#v", out)
	}
}

type batchAuthorityStub struct {
	values map[string]org.ParentAuthority
	calls  int
}

func (s *batchAuthorityStub) ParentAuthority(_ context.Context, actor identity.User) (org.ParentAuthority, error) {
	return s.values[actor.ID], nil
}

func (s *batchAuthorityStub) ParentAuthorities(_ context.Context, ids []string) (map[string]org.ParentAuthority, error) {
	s.calls++
	out := make(map[string]org.ParentAuthority, len(ids))
	for _, id := range ids {
		out[id] = s.values[id]
	}
	return out, nil
}

func TestWeeklyReportsForParentsUsesOneBulkAuthorityAndOwnerDomainBatches(t *testing.T) {
	authority := &batchAuthorityStub{values: map[string]org.ParentAuthority{
		"parent-1": {Relationships: []org.ParentStudentRelationship{
			{ID: "r1", StudentID: "student-1", Status: "active"},
		}},
		"parent-2": {Relationships: []org.ParentStudentRelationship{
			{ID: "r2", StudentID: "student-2", Status: "active"},
			{ID: "r3", StudentID: "student-1", Status: "active"},
		}},
	}}
	students := &studentDirectoryStub{rows: []identity.ParentStudentProfile{
		{ID: "student-1", Name: "سارة"},
		{ID: "student-2", Name: "أحمد"},
	}}
	assess := &assessmentReaderStub{snapshots: map[string]assessment.ParentStudentAssessmentSnapshot{
		"student-1": {StudentID: "student-1", WeeklyAssessmentCount: 2, WeeklyAverageScore: 80},
		"student-2": {StudentID: "student-2", WeeklyAssessmentCount: 1, WeeklyAverageScore: 60},
	}}
	learningReader := &learningReaderStub{snapshots: map[string]learning.ParentStudentLearningSnapshot{
		"student-1": {StudentID: "student-1"},
		"student-2": {StudentID: "student-2"},
	}}
	service := NewService(authority, students, assess, learningReader)
	end := time.Date(2026, 9, 27, 5, 0, 0, 0, time.UTC)
	out, err := service.WeeklyReportsForParents(
		context.Background(),
		[]string{"parent-1", "parent-2"},
		end,
	)
	if err != nil {
		t.Fatal(err)
	}
	if authority.calls != 1 {
		t.Fatalf("expected one bulk authority read, got %d", authority.calls)
	}
	if !reflect.DeepEqual(students.ids, []string{"student-1", "student-2"}) ||
		!reflect.DeepEqual(assess.snapshotIDs, []string{"student-1", "student-2"}) ||
		!reflect.DeepEqual(learningReader.ids, []string{"student-1", "student-2"}) {
		t.Fatalf("owner-domain readers were not batched/deduplicated: students=%v assess=%v learning=%v", students.ids, assess.snapshotIDs, learningReader.ids)
	}
	if len(out["parent-1"].Children) != 1 || len(out["parent-2"].Children) != 2 {
		t.Fatalf("unexpected parent report composition %#v", out)
	}
}

func TestResultsRejectsRevokedParentRelationshipBeforeAssessmentRead(t *testing.T) {
	assess := &assessmentReaderStub{results: assessment.ParentResultPage{}}
	service := NewService(authorityStub{value: org.ParentAuthority{Relationships: []org.ParentStudentRelationship{
		{ID: "r1", StudentID: "student-1", Status: "revoked"},
		{ID: "r2", StudentID: "student-2", Status: "active"},
	}}}, &studentDirectoryStub{}, assess, &learningReaderStub{})

	if _, err := service.Results(context.Background(), parentActor(), "student-1", 1, 20); !errors.Is(err, ErrForbidden) {
		t.Fatalf("revoked child should be forbidden, got %v", err)
	}
	if assess.resultCalls != 0 {
		t.Fatalf("revoked child reached assessment reader: %d calls", assess.resultCalls)
	}
	if _, err := service.Results(context.Background(), parentActor(), "student-2", 1, 20); err != nil {
		t.Fatalf("active linked child should remain readable, got %v", err)
	}
	if assess.resultCalls != 1 {
		t.Fatalf("expected only one authorized assessment read, got %d", assess.resultCalls)
	}
}
