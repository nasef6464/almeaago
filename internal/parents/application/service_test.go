package application

import (
	"context"
	"errors"
	"fmt"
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
	snapshotIDs    []string
	snapshotCalls  [][]string
	since, through time.Time
	resultCalls    int
	resultTotal    int
	snapshots      map[string]assessment.ParentStudentAssessmentSnapshot
	results        assessment.ParentResultPage
}

func (s *assessmentReaderStub) ParentStudentAssessmentSnapshots(_ context.Context, ids []string, since, through time.Time, _ int) (map[string]assessment.ParentStudentAssessmentSnapshot, error) {
	s.snapshotIDs = append([]string(nil), ids...)
	s.snapshotCalls = append(s.snapshotCalls, append([]string(nil), ids...))
	s.since, s.through = since, through
	return s.snapshots, nil
}

func (s *assessmentReaderStub) ParentStudentResults(_ context.Context, _ string, page, limit int) (assessment.ParentResultPage, error) {
	s.resultCalls++
	if s.resultTotal == 0 {
		return s.results, nil
	}
	start := (page - 1) * limit
	end := start + limit
	if end > s.resultTotal {
		end = s.resultTotal
	}
	items := []assessment.ParentResultSummary{}
	for i := start; i < end; i++ {
		items = append(items, assessment.ParentResultSummary{AttemptID: fmt.Sprintf("attempt-%d", i+1), AttemptNumber: i + 1})
	}
	return assessment.ParentResultPage{Items: items, Page: page, Limit: limit, HasMore: end < s.resultTotal}, nil
}

type learningReaderStub struct {
	ids       []string
	snapshots map[string]learning.ParentStudentLearningSnapshot
}

func (s *learningReaderStub) ParentStudentLearningSnapshots(_ context.Context, ids []string, _ int) (map[string]learning.ParentStudentLearningSnapshot, error) {
	s.ids = append([]string(nil), ids...)
	return s.snapshots, nil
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
		"student-1": {StudentID: "student-1", HasLearningEvidence: true, WeakSkills: []learning.ParentWeakSkill{{
			SkillID: "skill-1", SkillName: "النسب", Mastery: 42, RecommendedAction: "خطة علاج عاجلة",
		}}},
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
		child.NextAction != "استكمل قياس المهارة قبل الحكم على مستواها." || !child.HasLearningEvidence || len(child.SchoolIDs) != 2 {
		t.Fatalf("unexpected child summary: %#v", child)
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
	if len(out.Children) != 1 || out.Children[0].StudyMinutes != 7 || out.Children[0].NextAction != "استكمل قياس المهارة قبل الحكم على مستواها." {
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

func manyChildren(count int) (org.ParentAuthority, []identity.ParentStudentProfile) {
	authority := org.ParentAuthority{}
	profiles := make([]identity.ParentStudentProfile, 0, count)
	for i := 1; i <= count; i++ {
		id := fmt.Sprintf("student-%02d", i)
		authority.Relationships = append(authority.Relationships, org.ParentStudentRelationship{
			ID: "rel-" + id, StudentID: id, Status: "active",
		})
		profiles = append(profiles, identity.ParentStudentProfile{ID: id, Name: fmt.Sprintf("child-%02d", i)})
	}
	return authority, profiles
}

func TestParentPagesTwentyTwoChildrenAndEmptyLaterPage(t *testing.T) {
	authority, profiles := manyChildren(22)
	assess := &assessmentReaderStub{}
	service := NewService(authorityStub{value: authority}, &studentDirectoryStub{rows: profiles}, assess, &learningReaderStub{})
	now := time.Date(2026, 9, 26, 12, 0, 0, 0, time.UTC)
	service.now = func() time.Time { return now }

	first, err := service.Dashboard(context.Background(), parentActor(), 1, 20)
	if err != nil || len(first.Children) != 20 || !first.HasMore || first.Summary.TotalChildren != 22 {
		t.Fatalf("first dashboard page: children=%d hasMore=%v total=%d err=%v", len(first.Children), first.HasMore, first.Summary.TotalChildren, err)
	}
	second, err := service.Dashboard(context.Background(), parentActor(), 2, 20)
	if err != nil || len(second.Children) != 2 || second.HasMore || second.Children[0].StudentID != "student-21" || second.Children[1].StudentID != "student-22" {
		t.Fatalf("second dashboard page: %+v err=%v", second, err)
	}
	if !assess.through.Equal(now) || !assess.since.Equal(now.Add(-7*24*time.Hour)) {
		t.Fatalf("dashboard assessment window = %v..%v, want %v..%v", assess.since, assess.through, now.Add(-7*24*time.Hour), now)
	}
	empty, err := service.Dashboard(context.Background(), parentActor(), 3, 20)
	if err != nil || len(empty.Children) != 0 || empty.HasMore || empty.Summary.TotalChildren != 22 || empty.Page != 3 {
		t.Fatalf("empty later dashboard page must keep the linked total: %+v err=%v", empty, err)
	}
	weekly, err := service.WeeklyReport(context.Background(), parentActor(), 2, 20)
	if err != nil || len(weekly.Children) != 2 || weekly.HasMore || !weekly.PeriodStart.Equal(now.Add(-7*24*time.Hour)) || !weekly.PeriodEnd.Equal(now) {
		t.Fatalf("second weekly page/window: %+v err=%v", weekly, err)
	}
	weeklyEmpty, err := service.WeeklyReport(context.Background(), parentActor(), 3, 20)
	if err != nil || len(weeklyEmpty.Children) != 0 || weeklyEmpty.HasMore || weeklyEmpty.Page != 3 {
		t.Fatalf("empty later weekly page: %+v err=%v", weeklyEmpty, err)
	}
}

func TestResultsPagesFortyFiveResults(t *testing.T) {
	authority, profiles := manyChildren(1)
	assess := &assessmentReaderStub{resultTotal: 45}
	service := NewService(authorityStub{value: authority}, &studentDirectoryStub{rows: profiles}, assess, &learningReaderStub{})
	for page, want := range []int{20, 20, 5} {
		out, err := service.Results(context.Background(), parentActor(), "student-01", page+1, 20)
		if err != nil || len(out.Items) != want || out.HasMore != (page < 2) || out.Items[0].AttemptNumber != page*20+1 {
			t.Fatalf("results page %d: items=%d hasMore=%v err=%v", page+1, len(out.Items), out.HasMore, err)
		}
	}
}

func TestWeeklyReportsForParentsIncludesMoreThanFiftyChildrenInBoundedBatches(t *testing.T) {
	authority, profiles := manyChildren(55)
	batch := &batchAuthorityStub{values: map[string]org.ParentAuthority{"parent-1": authority}}
	assess := &assessmentReaderStub{}
	service := NewService(batch, &studentDirectoryStub{rows: profiles}, assess, &learningReaderStub{})
	out, err := service.WeeklyReportsForParents(context.Background(), []string{"parent-1"}, time.Date(2026, 9, 27, 5, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	report := out["parent-1"]
	if len(report.Children) != 55 || report.HasMore || report.Children[54].StudentID != "student-55" {
		t.Fatalf("scheduled report truncated children: children=%d hasMore=%v", len(report.Children), report.HasMore)
	}
	for _, call := range assess.snapshotCalls {
		if len(call) > 50 {
			t.Fatalf("assessment batch exceeded 50 students: %d", len(call))
		}
	}
	if len(assess.snapshotCalls) < 2 {
		t.Fatalf("expected bounded batches for 55 children, got %d calls", len(assess.snapshotCalls))
	}
}
