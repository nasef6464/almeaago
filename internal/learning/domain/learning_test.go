package domain

import (
	"testing"
	"time"
)

func TestSkillStatusThresholdsWithSufficientEvidence(t *testing.T) {
	now := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)
	cases := []struct {
		mastery float64
		want    string
	}{
		{49.9, "weak"},
		{50, "average"},
		{74.9, "average"},
		{75, "good"},
		{89.9, "good"},
		{90, "mastered"},
	}
	for _, tc := range cases {
		if got := SkillStatusFor(tc.mastery, MinMasteredEvidence, MinMasteredDistinctQuestions, now, now); got != tc.want {
			t.Fatalf("mastery %.1f: want %s got %s", tc.mastery, tc.want, got)
		}
	}
}

func TestRecommendedActionUsesDeterministicLegacyBands(t *testing.T) {
	if got := RecommendedAction(40, 1); got != "خطة علاج عاجلة: شرح + تدريب + اختبار موجه" {
		t.Fatalf("weak action mismatch: %q", got)
	}
	if got := RecommendedAction(55, 2); got != "إضافة تدريب قصير ومتابعة الأداء" {
		t.Fatalf("developing action mismatch: %q", got)
	}
	if got := RecommendedAction(55, 3); got != "زيادة التدريب ثم اختبار ساهر علاجي" {
		t.Fatalf("repeated weak action mismatch: %q", got)
	}
	if got := RecommendedAction(75, 1); got != "تثبيت المهارة بتدريب خفيف وإعادة قياس لاحقًا" {
		t.Fatalf("good action mismatch: %q", got)
	}
}

func TestSM2InitialEvidenceScheduling(t *testing.T) {
	now := time.Date(2026, 9, 26, 3, 0, 0, 0, time.UTC)
	correct := SM2(SM2Card{EaseFactor: 2.5, Interval: 1}, 4, now)
	if correct.Repetitions != 1 || correct.Interval != 1 || correct.EaseFactor != 2.5 {
		t.Fatalf("correct schedule mismatch: %#v", correct)
	}
	if !correct.NextReview.Equal(now.Add(24 * time.Hour)) {
		t.Fatalf("correct due mismatch: %s", correct.NextReview)
	}
	wrong := SM2(SM2Card{EaseFactor: 2.5, Interval: 1}, 2, now)
	if wrong.Repetitions != 0 || wrong.Interval != 1 {
		t.Fatalf("wrong schedule mismatch: %#v", wrong)
	}
}

// Numeric MEAS examples: a high average alone never earns "mastered".
func TestMasteredGateEvidenceDistinctRecency(t *testing.T) {
	now := time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC)
	cases := []struct {
		mastery            float64
		evidence, distinct int
		ageDays            int
		want               string
	}{
		{100, 1, 1, 0, "good"}, // one correct answer
		{100, 4, 4, 0, "good"}, // below evidence minimum
		{100, 5, 1, 0, "good"}, // same question repeated
		{100, 5, 5, 0, "mastered"},
		{90, 9, 9, 60, "mastered"}, // recency boundary
		{90, 9, 9, 61, "good"},     // stale
		{90, 9, 9, -1, "good"},     // future-dated
		{89.9, 20, 20, 0, "good"},
	}
	for _, tc := range cases {
		last := now.Add(-time.Duration(tc.ageDays) * 24 * time.Hour)
		if got := SkillStatusFor(tc.mastery, tc.evidence, tc.distinct, last, now); got != tc.want {
			t.Fatalf("mastery=%v evidence=%d distinct=%d age=%dd: want %s got %s",
				tc.mastery, tc.evidence, tc.distinct, tc.ageDays, tc.want, got)
		}
	}
	if got := EffectiveSkillStatus("mastered", 9, now.Add(-61*24*time.Hour), now); got != "good" {
		t.Fatalf("stale stored mastered must downgrade, got %s", got)
	}
	if got := EffectiveSkillStatus("mastered", 9, now, now); got != "mastered" {
		t.Fatalf("fresh stored mastered must stay, got %s", got)
	}
}
