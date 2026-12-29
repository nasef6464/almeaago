package application

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"
)

func gap(id string, effort, priority int) ContentGapTask {
	return ContentGapTask{ID: id, PathID: "p", SubjectID: "s", SkillID: id, TargetVersion: "v", Kind: GapQuestionBank, Required: 3, Available: 1, EffortMinutes: effort, PriorityPoints: priority}
}
func TestContentGapPriorityOptimal(t *testing.T) {
	s := ContentGapSnapshot{Revision: "r", BudgetMinutes: 10, Tasks: []ContentGapTask{gap("a", 6, 9), gap("b", 5, 8), gap("c", 5, 8), gap("d", 11, 100)}}
	p, e := ProposeContentGapPriority(context.Background(), s)
	if e != nil || !reflect.DeepEqual(p.SelectedTaskIDs, []string{"b", "c"}) || p.PriorityPoints != 16 || p.Minutes != 10 || p.Deferred[1].Reason != "effort_exceeds_budget" {
		t.Fatalf("%+v %v", p, e)
	}
	s.Tasks[0], s.Tasks[3] = s.Tasks[3], s.Tasks[0]
	q, e := ProposeContentGapPriority(context.Background(), s)
	if e != nil || !reflect.DeepEqual(p, q) {
		t.Fatal("nondeterministic")
	}
	p.SelectedTaskIDs = []string{"a"}
	p.Minutes = 6
	p.PriorityPoints = 9
	p.Deferred = []ContentGapDeferred{{"b", "budget_tradeoff"}, {"c", "budget_tradeoff"}, {"d", "effort_exceeds_budget"}}
	if !errors.Is(VerifyContentGapPriority(context.Background(), s, p), ErrInvalidContentGapProposal) {
		t.Fatal("suboptimal proposal accepted")
	}
}
func TestContentGapPriorityInventoryAndTie(t *testing.T) {
	s := ContentGapSnapshot{Revision: "r", BudgetMinutes: 5, Tasks: []ContentGapTask{gap("b", 5, 8), gap("a", 5, 8), gap("c", 1, 100)}}
	s.Tasks[2].Available = 3
	p, e := ProposeContentGapPriority(context.Background(), s)
	if e != nil || !reflect.DeepEqual(p.SelectedTaskIDs, []string{"a"}) || p.Deferred[1].Reason != "no_verified_gap" {
		t.Fatalf("%+v %v", p, e)
	}
	s.Tasks[2].SkillID = "a"
	if _, e = ProposeContentGapPriority(context.Background(), s); !errors.Is(e, ErrInvalidContentGapSnapshot) {
		t.Fatal("duplicate target accepted")
	}
	ctx, cancel := context.WithDeadline(context.Background(), time.Now().Add(-time.Second))
	defer cancel()
	if _, e = ProposeContentGapPriority(ctx, s); !errors.Is(e, context.DeadlineExceeded) {
		t.Fatal(e)
	}
}
func BenchmarkContentGapPriorityBounded(b *testing.B) {
	s := ContentGapSnapshot{Revision: "r", BudgetMinutes: 4800}
	for i := 0; i < 200; i++ {
		s.Tasks = append(s.Tasks, gap(fmt.Sprint(i), 20+i%20, 1+i%17))
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, e := ProposeContentGapPriority(context.Background(), s); e != nil {
			b.Fatal(e)
		}
	}
}
