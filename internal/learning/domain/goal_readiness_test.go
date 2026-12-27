package domain

import (
	"errors"
	"strconv"
	"testing"
	"time"
)

func goalReadinessFixture() GoalReadinessInput {
	return GoalReadinessInput{
		StudentID: "student", DataRevision: "fixture-v1",
		EvaluatedAt: time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC),
		Goal:        GoalSkillSet{ID: "goal", Version: "goal-v1", PathID: "path"},
		Policy:      GoalReadinessPolicy{Version: "test-policy-v1", MinimumEvidence: 3, MaxEvidenceAgeDays: 30},
	}
}

func TestGoalCoverageCountsAllTenTargetSkills(t *testing.T) {
	input := goalReadinessFixture()
	for i := 1; i <= 10; i++ {
		skillID := strconv.Itoa(i)
		input.Goal.Skills = append(input.Goal.Skills, GoalSkill{
			SubjectID: "subject", SkillID: skillID, Weight: 1,
		})
		if i <= 3 {
			input.Evidence = append(input.Evidence, GoalSkillEvidence{
				StudentID: "student", PathID: "path", SubjectID: "subject", SkillID: skillID,
				EligibleCount: 3, LastEvidenceAt: input.EvaluatedAt,
			})
		}
	}
	got, err := EvaluateGoalReadiness(input)
	if err != nil {
		t.Fatal(err)
	}
	if got.Coverage != .3 || got.CoveredSkills != 3 || got.TotalSkills != 10 || len(got.MissingSkills) != 7 {
		t.Fatalf("want coverage .3 and seven unmeasured skills, got %+v", got)
	}
	for _, gap := range got.MissingSkills {
		if gap.Reason != "NOT_MEASURED" {
			t.Fatalf("missing evidence is not a low score: %+v", gap)
		}
	}
	if got.DataRevision != input.DataRevision || got.GoalVersion != input.Goal.Version ||
		got.PolicyVersion != input.Policy.Version || !got.EvaluatedAt.Equal(input.EvaluatedAt) {
		t.Fatalf("missing reproducibility metadata: %+v", got)
	}
}

func TestGoalCoverageSeparatesFreshnessAndStudentSubjectScope(t *testing.T) {
	input := goalReadinessFixture()
	input.Goal.Skills = []GoalSkill{
		{SubjectID: "subject", SkillID: "fresh", Weight: 3},
		{SubjectID: "subject", SkillID: "stale", Weight: 1},
		{SubjectID: "subject", SkillID: "few", Weight: 1},
		{SubjectID: "subject", SkillID: "other", Weight: 1},
	}
	input.Evidence = []GoalSkillEvidence{
		{StudentID: "student", PathID: "path", SubjectID: "subject", SkillID: "fresh", EligibleCount: 3, LastEvidenceAt: input.EvaluatedAt.AddDate(0, 0, -30)},
		{StudentID: "student", PathID: "path", SubjectID: "subject", SkillID: "stale", EligibleCount: 3, LastEvidenceAt: input.EvaluatedAt.AddDate(0, 0, -31)},
		{StudentID: "student", PathID: "path", SubjectID: "subject", SkillID: "few", EligibleCount: 2, LastEvidenceAt: input.EvaluatedAt},
		{StudentID: "another", PathID: "path", SubjectID: "subject", SkillID: "other", EligibleCount: 3, LastEvidenceAt: input.EvaluatedAt},
		{StudentID: "student", PathID: "elsewhere", SubjectID: "subject", SkillID: "other", EligibleCount: 3, LastEvidenceAt: input.EvaluatedAt},
		{StudentID: "student", PathID: "path", SubjectID: "another", SkillID: "other", EligibleCount: 3, LastEvidenceAt: input.EvaluatedAt},
	}
	got, err := EvaluateGoalReadiness(input)
	if err != nil {
		t.Fatal(err)
	}
	if got.Coverage != .5 || got.CoveredSkills != 1 || len(got.MissingSkills) != 3 {
		t.Fatalf("wrong weighted and scoped coverage: %+v", got)
	}
	for i, reason := range []string{"STALE_EVIDENCE", "INSUFFICIENT_EVIDENCE", "NOT_MEASURED"} {
		if got.MissingSkills[i].Reason != reason {
			t.Fatalf("gap %d: want %s, got %+v", i, reason, got.MissingSkills[i])
		}
	}
}

func TestGoalCoverageFailsClosedOnAmbiguousInputs(t *testing.T) {
	cases := map[string]func(*GoalReadinessInput){
		"empty goal":        func(input *GoalReadinessInput) { input.Goal.Skills = nil },
		"no policy version": func(input *GoalReadinessInput) { input.Policy.Version = "" },
		"same skill twice": func(input *GoalReadinessInput) {
			input.Goal.Skills = append(input.Goal.Skills, input.Goal.Skills[0])
		},
		"parent and child": func(input *GoalReadinessInput) {
			input.Goal.Skills = append(input.Goal.Skills, GoalSkill{SubjectID: "subject", SkillID: "child", ParentSkillID: "target", Weight: 1})
		},
		"replayed summary": func(input *GoalReadinessInput) { input.Evidence = append(input.Evidence, input.Evidence[0]) },
		"future evidence":  func(input *GoalReadinessInput) { input.Evidence[0].LastEvidenceAt = input.EvaluatedAt.Add(time.Second) },
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			input := goalReadinessFixture()
			input.Goal.Skills = []GoalSkill{{SubjectID: "subject", SkillID: "target", Weight: 1}}
			input.Evidence = []GoalSkillEvidence{{
				StudentID: "student", PathID: "path", SubjectID: "subject", SkillID: "target",
				EligibleCount: 3, LastEvidenceAt: input.EvaluatedAt,
			}}
			change(&input)
			if _, err := EvaluateGoalReadiness(input); !errors.Is(err, ErrInvalidGoalReadiness) {
				t.Fatalf("expected invalid input, got %v", err)
			}
		})
	}
}
