package application

import (
	"context"
	"fmt"
	"reflect"
	"testing"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func proposalWrite() learning.StudyPlanWrite {
	return learning.StudyPlanWrite{Name: "proposal", PathID: "p", SubjectIDs: []string{"s"}, StartDate: "2026-12-28", EndDate: "2026-12-30", OffDays: []learning.StudyPlanWeekday{learning.StudyPlanTuesday}, DailyMinutes: 30, PreferredStartTime: "23:30"}
}
func proposalActivity(id string, duration, priority int) StudyPlanActivitySnapshot {
	return StudyPlanActivitySnapshot{ID: id, Revision: "approved-v1", PathID: "p", Priority: priority, Item: learning.StudyPlanItemSeed{SubjectID: "s", ItemType: learning.StudyPlanLesson, LessonID: id, CourseID: "course", DurationMinutes: duration, Phase: learning.StudyPlanFoundation}}
}
func TestStudyPlanProposalBoundaries(t *testing.T) {
	w := proposalWrite()
	a := []StudyPlanActivitySnapshot{proposalActivity("a", 30, 9), proposalActivity("b", 15, 7), proposalActivity("c", 15, 7), proposalActivity("large", 45, 99)}
	got, err := ProposeStudyPlan(context.Background(), w, a)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Scheduled) != 3 || len(got.Deferred) != 1 || got.Deferred[0].ActivityID != "large" || got.Deferred[0].Reason != PlanDeferredOversized || got.TotalMinutes != 60 || got.TotalPriority != 23 {
		t.Fatalf("%+v", got)
	}
	if got.Scheduled[0].ActivityID != "b" || got.Scheduled[1].Item.ScheduledTime != "23:45" || got.Scheduled[2].Item.ScheduledDate != "2026-12-30" {
		t.Fatalf("%+v", got)
	}
	if err := VerifyStudyPlanProposal(w, a, got); err != nil {
		t.Fatal(err)
	}
	for i, j := 0, len(a)-1; i < j; i, j = i+1, j-1 {
		a[i], a[j] = a[j], a[i]
	}
	again, err := ProposeStudyPlan(context.Background(), w, a)
	if err != nil || !reflect.DeepEqual(got, again) {
		t.Fatalf("%+v %+v %v", got, again, err)
	}
}
func TestStudyPlanProposalDeferred(t *testing.T) {
	w := proposalWrite()
	w.EndDate = w.StartDate
	w.OffDays = []learning.StudyPlanWeekday{learning.StudyPlanMonday}
	a := []StudyPlanActivitySnapshot{proposalActivity("a", 30, 1)}
	got, err := ProposeStudyPlan(context.Background(), w, a)
	if err != nil || len(got.Scheduled) != 0 || len(got.Deferred) != 1 || got.Deferred[0].Reason != PlanDeferredNoDays {
		t.Fatalf("%+v %v", got, err)
	}
	w.OffDays = nil
	w.PreferredStartTime = "23:50"
	got, err = ProposeStudyPlan(context.Background(), w, a)
	if err != nil || len(got.Scheduled) != 0 || got.Deferred[0].Reason != PlanDeferredOversized {
		t.Fatalf("%+v %v", got, err)
	}
	w.PreferredStartTime = "17:00"
	a = append(a, proposalActivity("b", 30, 2))
	got, err = ProposeStudyPlan(context.Background(), w, a)
	if err != nil || len(got.Scheduled) != 1 || got.Scheduled[0].ActivityID != "b" || got.Deferred[0].Reason != PlanDeferredCapacity {
		t.Fatalf("%+v %v", got, err)
	}
}
func TestStudyPlanProposalPrerequisitesAndVerifier(t *testing.T) {
	w := proposalWrite()
	a := []StudyPlanActivitySnapshot{proposalActivity("a", 20, 1), proposalActivity("b", 10, 99)}
	a[1].BeforeActivityIDs = []string{"a"}
	got, err := ProposeStudyPlan(context.Background(), w, a)
	if err != nil || len(got.Scheduled) != 2 || got.Scheduled[0].ActivityID != "a" || got.Scheduled[1].Item.ScheduledDate != "2026-12-30" {
		t.Fatalf("%+v %v", got, err)
	}
	bad := got
	bad.Scheduled = append([]StudyPlanScheduledActivity(nil), got.Scheduled...)
	bad.Scheduled[1].Item.ScheduledDate = "2026-12-28"
	if VerifyStudyPlanProposal(w, a, bad) == nil {
		t.Fatal("accepted invalid prerequisite order or overlap")
	}
	bad = got
	bad.Scheduled = append([]StudyPlanScheduledActivity(nil), got.Scheduled...)
	bad.Scheduled[1].Revision = "stale"
	if VerifyStudyPlanProposal(w, a, bad) == nil {
		t.Fatal("accepted invalid revision")
	}
	bad = got
	bad.Scheduled = bad.Scheduled[:1]
	if VerifyStudyPlanProposal(w, a, bad) == nil {
		t.Fatal("accepted missing disposition")
	}
	a[0].BeforeActivityIDs = []string{"b"}
	if _, err := ProposeStudyPlan(context.Background(), w, a); err == nil {
		t.Fatal("accepted prerequisite cycle")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := ProposeStudyPlan(ctx, w, nil); err != context.Canceled {
		t.Fatalf("%v", err)
	}
}
func BenchmarkStudyPlanProposal200Activities(b *testing.B) {
	w := proposalWrite()
	w.EndDate = "2027-01-27"
	w.DailyMinutes = 90
	w.PreferredStartTime = "17:00"
	a := make([]StudyPlanActivitySnapshot, 200)
	for i := range a {
		a[i] = proposalActivity(fmt.Sprint(i), 10+(i%8)*5, 1+i%10)
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		got, err := ProposeStudyPlan(context.Background(), w, a)
		if err != nil || len(got.Scheduled)+len(got.Deferred) != len(a) {
			b.Fatalf("%v %+v", err, got)
		}
	}
}

func TestStudyPlanProposalDailyKnapsackOracle(t *testing.T) {
	for seed := 0; seed < 40; seed++ {
		w := proposalWrite()
		w.EndDate = w.StartDate
		w.DailyMinutes = 60
		w.PreferredStartTime = "17:00"
		a := make([]StudyPlanActivitySnapshot, 8)
		for i := range a {
			a[i] = proposalActivity(fmt.Sprint(i), 10+((seed+i*3)%7)*5, 1+(seed*5+i*7)%13)
		}
		best := 0
		for mask := 0; mask < 1<<len(a); mask++ {
			minutes, value := 0, 0
			for i, c := range a {
				if mask&(1<<i) != 0 {
					minutes += c.Item.DurationMinutes
					value += c.Priority
				}
			}
			if minutes <= w.DailyMinutes && value > best {
				best = value
			}
		}
		got, err := ProposeStudyPlan(context.Background(), w, a)
		if err != nil || got.TotalPriority != best {
			t.Fatalf("seed %d expected %d: %+v %v", seed, best, got, err)
		}
	}
}

func TestStudyPlanProposalExactMidnightAndLongActivities(t *testing.T) {
	w := proposalWrite()
	w.EndDate = w.StartDate
	w.PreferredStartTime = "23:50"
	a := []StudyPlanActivitySnapshot{proposalActivity("short", 10, 5), proposalActivity("oversized", 300, 100), proposalActivity("medium", 20, 10)}
	got, err := ProposeStudyPlan(context.Background(), w, a)
	if err != nil || len(got.Scheduled) != 1 || got.Scheduled[0].Item.ScheduledTime != "23:50" || got.TotalMinutes != 10 || len(got.Deferred) != 2 {
		t.Fatalf("%+v %v", got, err)
	}
	for _, d := range got.Deferred {
		if d.Reason != PlanDeferredOversized {
			t.Fatalf("%+v", d)
		}
	}
}
func TestStudyPlanProposalItemLimitsAndInvalidEvidence(t *testing.T) {
	w := proposalWrite()
	w.EndDate = "2027-01-28"
	w.OffDays = nil
	w.DailyMinutes = 240
	w.PreferredStartTime = "17:00"
	a := make([]StudyPlanActivitySnapshot, 200)
	for i := range a {
		a[i] = proposalActivity(fmt.Sprint(i), 10, i+1)
	}
	got, err := ProposeStudyPlan(context.Background(), w, a)
	if err != nil || len(got.Scheduled) != studyPlanMaxItems || len(got.Deferred) != 40 {
		t.Fatalf("%v, scheduled=%d deferred=%d", err, len(got.Scheduled), len(got.Deferred))
	}
	counts := map[string]int{}
	for _, s := range got.Scheduled {
		counts[s.Item.ScheduledDate]++
		if counts[s.Item.ScheduledDate] > planProposalMaxDayItems {
			t.Fatal("day item cap exceeded")
		}
	}
	for _, d := range got.Deferred {
		if d.Reason != PlanDeferredItemLimit {
			t.Fatalf("%+v", d)
		}
	}
	bad := got
	bad.Deferred = append([]StudyPlanDeferredActivity(nil), got.Deferred...)
	bad.Deferred[0].Reason = PlanDeferredNoDays
	if VerifyStudyPlanProposal(w, a, bad) == nil {
		t.Fatal("accepted forged deferral reason")
	}
	for _, mutate := range []func([]StudyPlanActivitySnapshot){
		func(a []StudyPlanActivitySnapshot) { a[0].Revision = "" },
		func(a []StudyPlanActivitySnapshot) { a[0].PathID = "other" },
		func(a []StudyPlanActivitySnapshot) { a[0].Item.SubjectID = "other" },
		func(a []StudyPlanActivitySnapshot) { a[0].Item.LessonID = a[1].Item.LessonID },
		func(a []StudyPlanActivitySnapshot) { a[0].Item.LibraryItemID = "wrong-shape" },
		func(a []StudyPlanActivitySnapshot) { a[0].BeforeActivityIDs = []string{"missing"} },
	} {
		items := append([]StudyPlanActivitySnapshot(nil), a[:2]...)
		mutate(items)
		if _, err := ProposeStudyPlan(context.Background(), w, items); err == nil {
			t.Fatal("accepted invalid snapshot")
		}
	}
}

func TestStudyPlanProposalSkipCompletedAssessments(t *testing.T) {
	w := proposalWrite()
	w.SkipCompletedAssessments = true
	c := proposalActivity("exam", 30, 10)
	c.Item.ItemType = learning.StudyPlanAssessment
	c.Item.LessonID = ""
	c.Item.AssessmentPlacementID = "approved-placement"
	if _, err := ProposeStudyPlan(context.Background(), w, []StudyPlanActivitySnapshot{c}); err == nil {
		t.Fatal("missing verified completion status accepted")
	}
	c.CompletionKnown = true
	c.Completed = true
	got, err := ProposeStudyPlan(context.Background(), w, []StudyPlanActivitySnapshot{c})
	if err != nil || len(got.Scheduled) != 0 || len(got.Deferred) != 1 || got.Deferred[0].Reason != PlanDeferredCompleted {
		t.Fatalf("%+v %v", got, err)
	}
	w.SkipCompletedAssessments = false
	got, err = ProposeStudyPlan(context.Background(), w, []StudyPlanActivitySnapshot{c})
	if err != nil || len(got.Scheduled) != 1 {
		t.Fatalf("%+v %v", got, err)
	}
}
