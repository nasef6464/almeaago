package application

import (
	"context"
	"fmt"
	"reflect"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

func ataInt(n int) *int { return &n }

func ataCandidate(id, skill string, score int) ATACandidate {
	return ATACandidate{
		Question: assessment.EligibleSelfQuizQuestion{ID: id, Version: 1, PathID: "p", SubjectID: "s", SectionID: "sec", SkillIDs: []string{skill}},
		Points:   1, Relevance: ataInt(score), Discrimination: ataInt(1),
		DurationSeconds: ataInt(20), Difficulty: ataInt(5), ExposedKnown: true,
		PassageKnown: true, FamilyKnown: true,
	}
}

func ataFixture() (ATARequest, []ATACandidate) {
	req := ATARequest{PathID: "p", Count: 4, MaxDurationSeconds: 80, DifficultySum: &ATARange{Min: 20, Max: 20},
		ExcludeExposed: true, DistinctFamilies: true,
		Quotas: []ATAQuota{{Axis: ATASkill, ID: "A", Range: ATARange{Min: 2, Max: 2}}, {Axis: ATASkill, ID: "B", Range: ATARange{Min: 2, Max: 2}}, {Axis: ATASubject, ID: "s", Range: ATARange{Min: 4, Max: 4}}, {Axis: ATASection, ID: "sec", Range: ATARange{Min: 4, Max: 4}}},
	}
	c := []ATACandidate{ataCandidate("a", "A", 10), ataCandidate("b", "B", 10), ataCandidate("c", "A", 9), ataCandidate("d", "B", 9), ataCandidate("e", "B", 8), ataCandidate("f", "A", 8), ataCandidate("exposed", "A", 100)}
	c[0].FamilyID = "f1"
	c[1].FamilyID = "f1"
	c[2].PassageID = "passage"
	c[2].PassageSize = 2
	c[3].PassageID = "passage"
	c[3].PassageSize = 2
	c[6].Exposed = true
	return req, c
}

func TestATAOptimalAndDeterministic(t *testing.T) {
	req, c := ataFixture()
	got, err := OptimizeATA(context.Background(), req, c)
	if err != nil || got.Status != ATAOptimal || got.Objective != 36 {
		t.Fatalf("got %+v, %v", got, err)
	}
	if err := VerifyATA(req, c, got.Placements); err != nil {
		t.Fatal(err)
	}
	for i, j := 0, len(c)-1; i < j; i, j = i+1, j-1 {
		c[i], c[j] = c[j], c[i]
	}
	again, err := OptimizeATA(context.Background(), req, c)
	if err != nil || !reflect.DeepEqual(got, again) {
		t.Fatalf("permutation changed output: %+v %+v %v", got, again, err)
	}
}

func TestATAInfeasibleAndTimeout(t *testing.T) {
	req, c := ataFixture()
	req.MaxDurationSeconds = 79
	got, err := OptimizeATA(context.Background(), req, c)
	if err != nil || got.Status != ATAInfeasible || len(got.Placements) != 0 {
		t.Fatalf("%+v, %v", got, err)
	}
	req.MaxDurationSeconds = 80
	req.NodeLimit = 1
	got, err = OptimizeATA(context.Background(), req, c)
	if err != nil || got.Status != ATAUnknown || len(got.Placements) != 0 {
		t.Fatalf("%+v, %v", got, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	got, err = OptimizeATA(ctx, req, c)
	if err != nil || got.Status != ATAUnknown {
		t.Fatalf("%+v, %v", got, err)
	}
}

func TestATAVerifierRejectsFalsifiedPlacements(t *testing.T) {
	req, c := ataFixture()
	got, err := OptimizeATA(context.Background(), req, c)
	if err != nil {
		t.Fatal(err)
	}
	for _, mutate := range []func([]assessment.QuestionPlacement){
		func(p []assessment.QuestionPlacement) { p[0].QuestionVersion++ },
		func(p []assessment.QuestionPlacement) { p[0].QuestionID = p[1].QuestionID },
		func(p []assessment.QuestionPlacement) { p[0].QuestionID = "exposed" },
		func(p []assessment.QuestionPlacement) { p[0].Points = 999 },
		func(p []assessment.QuestionPlacement) { p[0].SectionID = "other" },
	} {
		copyOf := append([]assessment.QuestionPlacement(nil), got.Placements...)
		mutate(copyOf)
		if VerifyATA(req, c, copyOf) == nil {
			t.Fatalf("accepted falsified placements %+v", copyOf)
		}
	}
	c[2].DurationSeconds = nil
	if got, err := OptimizeATA(context.Background(), req, c); err == nil {
		t.Fatalf("accepted unknown required duration: %+v", got)
	}
}

func BenchmarkATA500Candidates(b *testing.B) {
	req := ATARequest{PathID: "p", Count: 20, NodeLimit: 5000, Quotas: []ATAQuota{{Axis: ATASkill, ID: "A", Range: ATARange{Min: 10, Max: 10}}, {Axis: ATASkill, ID: "B", Range: ATARange{Min: 10, Max: 10}}}}
	c := make([]ATACandidate, 500)
	for i := range c {
		skill := "A"
		if i%2 != 0 {
			skill = "B"
		}
		c[i] = ataCandidate(fmt.Sprint(i), skill, 500-i)
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		got, err := OptimizeATA(context.Background(), req, c)
		if err != nil || (got.Status != ATAOptimal && got.Status != ATAFeasible) || got.Objective != 9810 {
			b.Fatalf("%+v %v", got, err)
		}
	}
}

// The verifier and exhaustive enumeration act as an independent small-form oracle.
func TestATAAgainstExhaustiveOracle(t *testing.T) {
	for seed := 0; seed < 30; seed++ {
		req, c := ataFixture()
		c[4].Question.SkillIDs = []string{"A", "B", "B"} // Count each distinct matching skill once.
		c[0].Relevance = ataInt(seed % 11)
		c[5].Difficulty = ataInt(seed % 7)
		req.DifficultySum = &ATARange{Min: 18, Max: 21}
		var best int64 = -1
		for mask := 0; mask < 1<<len(c); mask++ {
			var placements []assessment.QuestionPlacement
			var score int64
			for i, candidate := range c {
				if mask&(1<<i) == 0 {
					continue
				}
				placements = append(placements, assessment.QuestionPlacement{QuestionID: candidate.Question.ID, QuestionVersion: candidate.Question.Version, SectionID: candidate.Question.SectionID, SortOrder: len(placements) + 1, Points: candidate.Points})
				score += int64(*candidate.Relevance) * int64(*candidate.Discrimination)
			}
			if VerifyATA(req, c, placements) == nil && score > best {
				best = score
			}
		}
		got, err := OptimizeATA(context.Background(), req, c)
		if err != nil {
			t.Fatal(err)
		}
		if best < 0 {
			if got.Status != ATAInfeasible {
				t.Fatalf("seed %d expected infeasible: %+v", seed, got)
			}
		} else if got.Status != ATAOptimal || got.Objective != best {
			t.Fatalf("seed %d expected optimum %d: %+v", seed, best, got)
		}
	}
}

func TestATAStoppedIncumbentAndIncompletePassage(t *testing.T) {
	req, c := ataFixture()
	found := false
	for cap := 2; cap < 100; cap++ {
		req.NodeLimit = cap
		got, err := OptimizeATA(context.Background(), req, c)
		if err != nil {
			t.Fatal(err)
		}
		if got.Nodes > cap {
			t.Fatalf("node budget exceeded: %+v", got)
		}
		if got.Status == ATAFeasible {
			if got.StopReason != "node_limit" || VerifyATA(req, c, got.Placements) != nil {
				t.Fatalf("invalid incumbent: %+v", got)
			}
			found = true
			break
		}
	}
	if !found {
		t.Fatal("expected verified feasible incumbent before exhaustion")
	}
	req.NodeLimit = 0
	req.Count = 1
	req.Quotas = nil
	req.DifficultySum = nil
	only := []ATACandidate{c[2]}
	got, err := OptimizeATA(context.Background(), req, only)
	if err != nil || got.Status != ATAInfeasible {
		t.Fatalf("incomplete passage selected: %+v, %v", got, err)
	}
	if VerifyATA(req, only, []assessment.QuestionPlacement{{QuestionID: c[2].Question.ID, QuestionVersion: 1, SectionID: "sec", SortOrder: 1, Points: 1}}) == nil {
		t.Fatal("verifier accepted partial passage")
	}
}

func TestATARejectsInvalidEvidence(t *testing.T) {
	req, c := ataFixture()
	edits := []struct {
		name string
		edit func(*ATARequest, []ATACandidate)
	}{
		{"path mismatch", func(_ *ATARequest, c []ATACandidate) { c[0].Question.PathID = "other" }},
		{"duplicate question version", func(_ *ATARequest, c []ATACandidate) { c[0].Question.ID = c[1].Question.ID; c[0].Question.Version = 2 }},
		{"missing exposure", func(_ *ATARequest, c []ATACandidate) { c[0].ExposedKnown = false }},
		{"missing discrimination", func(_ *ATARequest, c []ATACandidate) { c[0].Discrimination = nil }},
		{"missing passage", func(_ *ATARequest, c []ATACandidate) { c[0].PassageKnown = false }},
		{"missing family", func(_ *ATARequest, c []ATACandidate) { c[0].FamilyKnown = false }},
		{"inconsistent passage", func(_ *ATARequest, c []ATACandidate) { c[2].PassageSize = 1 }},
		{"duplicate quota", func(r *ATARequest, _ []ATACandidate) { r.Quotas = append(r.Quotas, r.Quotas[0]) }},
		{"oversized count", func(r *ATARequest, _ []ATACandidate) { r.Count = 1000000 }},
	}
	for _, tc := range edits {
		t.Run(tc.name, func(t *testing.T) {
			r, items := ataFixture()
			tc.edit(&r, items)
			if _, err := OptimizeATA(context.Background(), r, items); err == nil {
				t.Fatal("accepted invalid evidence")
			}
		})
	}
	ctx, cancel := context.WithTimeout(context.Background(), 0)
	defer cancel()
	got, err := OptimizeATA(ctx, req, c)
	if err != nil || got.Status != ATAUnknown || got.StopReason != "deadline" || len(got.Placements) != 0 {
		t.Fatalf("%+v %v", got, err)
	}
}
