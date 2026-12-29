package application

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func scheduleFixture() SchedulingSnapshot {
	t := time.Date(2026, 12, 29, 9, 0, 0, 0, time.UTC)
	s := SchedulingSnapshot{SchoolID: "school", Revision: "r1"}
	for _, id := range []string{"1", "2", "3"} {
		s.Requests = append(s.Requests, SchedulingRequest{Intervention: learning.SchoolIntervention{ID: id, SchoolID: "school", ClassID: "class", PathID: "p", SubjectID: "s", SkillID: "skill", StudentID: id, Status: learning.InterventionActive}, Earliest: t, Latest: t.Add(time.Hour)})
	}
	s.Slots = []SupportSlot{{ID: "a", SchoolID: "school", ClassID: "class", PathID: "p", SubjectID: "s", SkillID: "skill", TeacherID: "teacher", AssignmentID: "assignment", Start: t, End: t.Add(30 * time.Minute), Capacity: 2, EligibleStudents: []string{"1", "2", "3"}}}
	return s
}
func TestSupportScheduleCapacityAndVerifier(t *testing.T) {
	ctx := context.Background()
	s := scheduleFixture()
	p, err := ProposeSupportSchedule(ctx, s)
	if err != nil || len(p.Sessions) != 1 || len(p.Sessions[0].InterventionIDs) != 2 || len(p.Deferred) != 1 || p.Deferred[0].Reason != "capacity_or_duplicate_student" {
		t.Fatalf("%+v %v", p, err)
	}
	s.Requests[0], s.Requests[2] = s.Requests[2], s.Requests[0]
	other, err := ProposeSupportSchedule(ctx, s)
	if err != nil || !reflect.DeepEqual(p, other) {
		t.Fatalf("not deterministic: %+v %v", other, err)
	}
	p.Sessions[0].InterventionIDs = append(p.Sessions[0].InterventionIDs, p.Deferred[0].InterventionID)
	p.Deferred = nil
	if !errors.Is(VerifySupportSchedule(ctx, s, p), ErrInvalidScheduleProposal) {
		t.Fatal("accepted overcapacity")
	}
}
func TestSupportScheduleScopeAndWindows(t *testing.T) {
	ctx := context.Background()
	s := scheduleFixture()
	s.Slots[0].EligibleStudents = []string{"1"}
	s.Requests[0].Earliest = s.Slots[0].End
	p, err := ProposeSupportSchedule(ctx, s)
	if err != nil || len(p.Sessions) != 0 || len(p.Deferred) != 3 || p.Deferred[0].Reason != "no_available_window" || p.Deferred[1].Reason != "no_eligible_assignment" {
		t.Fatalf("%+v %v", p, err)
	}
	s.Slots[0].AssignmentID = ""
	if _, err := ProposeSupportSchedule(ctx, s); !errors.Is(err, ErrInvalidSchedulingSnapshot) {
		t.Fatal("accepted unassigned slot")
	}
	s = scheduleFixture()
	s.Requests[0].Intervention.SchoolID = "outside"
	if _, err := ProposeSupportSchedule(ctx, s); !errors.Is(err, ErrInvalidSchedulingSnapshot) {
		t.Fatal("accepted outside school")
	}
}
func TestSupportScheduleFixedOverlapAndCancellation(t *testing.T) {
	ctx := context.Background()
	s := scheduleFixture()
	v := s.Slots[0]
	s.Fixed = []SupportCommitment{{TeacherID: v.TeacherID, Start: v.Start, End: v.End}}
	p, err := ProposeSupportSchedule(ctx, s)
	if err != nil || len(p.Sessions) != 0 || len(p.Deferred) != 3 || p.Deferred[0].Reason != "schedule_conflict" {
		t.Fatalf("%+v %v", p, err)
	}
	s.Fixed = nil
	v.ID = "b"
	s.Slots = append(s.Slots, v)
	p, err = ProposeSupportSchedule(ctx, s)
	if err != nil || len(p.Sessions) != 1 || len(p.Deferred) != 1 {
		t.Fatalf("%+v %v", p, err)
	}
	p.Sessions = append(p.Sessions, SupportSessionProposal{SlotID: "b", InterventionIDs: []string{p.Deferred[0].InterventionID}})
	p.Deferred = nil
	if !errors.Is(VerifySupportSchedule(ctx, s, p), ErrInvalidScheduleProposal) {
		t.Fatal("accepted overlap")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := ProposeSupportSchedule(cancelled, s); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	expired, stop := context.WithDeadline(ctx, time.Now().Add(-time.Second))
	defer stop()
	if _, err := ProposeSupportSchedule(expired, s); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatal(err)
	}
}
func BenchmarkSupportSchedule(b *testing.B) {
	s := scheduleFixture()
	for i := 0; i < b.N; i++ {
		if _, err := ProposeSupportSchedule(context.Background(), s); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkSupportScheduleBounded250(b *testing.B) {
	s := scheduleFixture()
	sample := s.Requests[0]
	slot := s.Slots[0]
	s.Requests = nil
	s.Slots = nil
	for i := 0; i < 250; i++ {
		r := sample
		r.Intervention.ID = fmt.Sprint(i)
		r.Intervention.StudentID = fmt.Sprint(i)
		r.Latest = sample.Earliest.Add(250 * time.Hour)
		s.Requests = append(s.Requests, r)
		v := slot
		v.ID = fmt.Sprint(i)
		v.Start = slot.Start.Add(time.Duration(i) * time.Hour)
		v.End = v.Start.Add(30 * time.Minute)
		v.EligibleStudents = []string{r.Intervention.StudentID}
		s.Slots = append(s.Slots, v)
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		p, err := ProposeSupportSchedule(context.Background(), s)
		if err != nil || len(p.Sessions) != 250 || len(p.Deferred) != 0 {
			b.Fatalf("unexpected allocation %d: %v", len(p.Sessions), err)
		}
	}
}
