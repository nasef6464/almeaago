package domain

import (
	"testing"
	"time"
)

func TestMasteryReadinessFromEvidence(t *testing.T) {
	now := time.Date(2026, 9, 28, 0, 0, 0, 0, time.UTC)
	r := MasteryReadinessFrom([]SkillProgress{{Mastery: 90, EvidenceCount: 3, LastEvidenceAt: now}, {Mastery: 70, EvidenceCount: 3, LastEvidenceAt: now}}, now)
	if r.TotalSkills != 2 || r.ReliableSkills != 2 || r.TotalEvidence != 6 {
		t.Fatalf("bad evidence summary: %+v", r)
	}
	if r.Mastery != 80 || r.Coverage != 1 || r.EvidenceConfidence != 1 {
		t.Fatalf("bad readiness inputs: %+v", r)
	}
	if r.Status != "ready_to_advance" || r.Score != 89 {
		t.Fatalf("bad readiness decision: %+v", r)
	}
}

func TestMasteryReadinessNeedsMeasurement(t *testing.T) {
	r := MasteryReadinessFrom([]SkillProgress{{Mastery: 95, EvidenceCount: 1}}, time.Now())
	if r.Status != "needs_measurement" {
		t.Fatalf("insufficient evidence must not advance: %+v", r)
	}
}

func TestMasteryReadinessRecencyAffectsScore(t *testing.T) {
	now := time.Date(2026, 9, 28, 0, 0, 0, 0, time.UTC)
	fresh := MasteryReadinessFrom([]SkillProgress{{Mastery: 70, EvidenceCount: 3, LastEvidenceAt: now}}, now)
	stale := MasteryReadinessFrom([]SkillProgress{{Mastery: 70, EvidenceCount: 3, LastEvidenceAt: now.Add(-90 * 24 * time.Hour)}}, now)
	if fresh.Recency != 1 || stale.Recency != .4 {
		t.Fatalf("unexpected recency factors: fresh=%+v stale=%+v", fresh, stale)
	}
	if stale.Score >= fresh.Score {
		t.Fatalf("stale evidence must reduce readiness score: fresh=%+v stale=%+v", fresh, stale)
	}
}

func TestMasteryReadinessIgnoresFutureEvidenceRecency(t *testing.T) {
	now := time.Date(2026, 12, 31, 20, 30, 0, 0, time.UTC)
	futureOnly := MasteryReadinessFrom([]SkillProgress{{Mastery: 100, EvidenceCount: 3, LastEvidenceAt: now.Add(5 * 24 * time.Hour)}}, now)
	if futureOnly.Recency != .5 || futureOnly.Mastery != 0 || futureOnly.EvidenceConfidence != 0 ||
		futureOnly.TotalEvidence != 0 || futureOnly.ReliableSkills != 0 || futureOnly.Status != "needs_measurement" {
		t.Fatalf("future evidence must not grant mastery, confidence, or recency: %+v", futureOnly)
	}
	mixed := MasteryReadinessFrom([]SkillProgress{
		{Mastery: 100, EvidenceCount: 1, LastEvidenceAt: now.Add(-24 * time.Hour)},
		{Mastery: 100, EvidenceCount: 3, LastEvidenceAt: now.Add(5 * 24 * time.Hour)},
	}, now)
	if mixed.Recency != 1 || mixed.TotalEvidence != 1 {
		t.Fatalf("valid past evidence must remain while future evidence is ignored: %+v", mixed)
	}
}

func TestMasteryReadinessFutureEvidenceDoesNotChangeDecision(t *testing.T) {
	now := time.Date(2026, 12, 31, 20, 30, 0, 0, time.UTC)
	past := []SkillProgress{{Mastery: 60, EvidenceCount: 3, LastEvidenceAt: now}}
	baseline := MasteryReadinessInScope(past, 2, now)
	withFuture := MasteryReadinessInScope(append(past, SkillProgress{
		Mastery: 100, EvidenceCount: 3, LastEvidenceAt: now.Add(5 * 24 * time.Hour),
	}), 2, now)
	if withFuture != baseline {
		t.Fatalf("future evidence changed readiness: baseline=%+v withFuture=%+v", baseline, withFuture)
	}
}

// Numeric MEAS examples (before -> after in comments; before values from
// the pre-policy formula reproduced in the batch simulation).
func TestMasteryReadinessUnmeasuredSkillsInDenominator(t *testing.T) {
	now := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)
	// 1 of 10 skills measured reliably at 90: coverage/confidence were
	// 1.0/1.0 with score 94; now 0.1/0.1 with score 63, needs measurement.
	r := MasteryReadinessInScope([]SkillProgress{{Mastery: 90, EvidenceCount: 3, LastEvidenceAt: now}}, 10, now)
	if r.TotalSkills != 10 || r.ReliableSkills != 1 || r.Coverage != .1 || r.EvidenceConfidence != .1 {
		t.Fatalf("unmeasured skills must enter denominator: %+v", r)
	}
	if r.Score != 63 || r.Status != "needs_measurement" {
		t.Fatalf("thin coverage must not claim readiness: %+v", r)
	}
	if r.PolicyVersion != MasteryPolicyVersion || !r.EvaluatedAt.Equal(now) {
		t.Fatalf("readiness must carry policy version and evaluation time: %+v", r)
	}
}

func TestMasteryReadinessPerSkillEvidenceCap(t *testing.T) {
	now := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)
	// Drilling one skill (100 x30 evidence) beside a failed skill (0 x3):
	// mastery was 91/score 95 uncapped; capped per skill it is 50/73.
	r := MasteryReadinessInScope([]SkillProgress{
		{Mastery: 100, EvidenceCount: 30, LastEvidenceAt: now},
		{Mastery: 0, EvidenceCount: 3, LastEvidenceAt: now},
	}, 2, now)
	if r.Mastery != 50 || r.EvidenceConfidence != 1 || r.Score != 73 {
		t.Fatalf("per-skill cap must stop evidence inflation: %+v", r)
	}
	// 30 evidence on 1 of 10 skills: confidence was 1.0, now 0.1.
	r = MasteryReadinessInScope([]SkillProgress{{Mastery: 100, EvidenceCount: 30, LastEvidenceAt: now}}, 10, now)
	if r.EvidenceConfidence != .1 || r.Score != 69 || r.Status != "needs_measurement" {
		t.Fatalf("confidence cap across scope: %+v", r)
	}
}

func TestMasteryReadinessStaleEvidenceNotReliable(t *testing.T) {
	now := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)
	// 70 x3 evidence from 90 days ago: reliable/coverage were 1/1.0 with
	// score 78; now 0/0 with score 58.
	r := MasteryReadinessInScope([]SkillProgress{{Mastery: 70, EvidenceCount: 3, LastEvidenceAt: now.Add(-90 * 24 * time.Hour)}}, 1, now)
	if r.ReliableSkills != 0 || r.Coverage != 0 || r.Score != 58 || r.Status != "needs_measurement" {
		t.Fatalf("stale evidence must not count as reliable: %+v", r)
	}
}
