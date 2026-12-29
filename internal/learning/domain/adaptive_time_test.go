package domain

import (
	"testing"
	"time"
)

func TestAdaptiveSelectionUsesDecisionTime(t *testing.T) {
	now := time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC)
	row := AdaptiveProgress{
		SkillProgress: SkillProgress{PathID: "path", SubjectID: "subject", SkillID: "skill", Mastery: 60, EvidenceCount: 3, LastEvidenceAt: now},
		RecentEvidence: []AdaptiveEvidence{
			{Mastery: 40, OccurredAt: now.Add(-time.Hour)},
			{Mastery: 60, OccurredAt: now},
			{Mastery: 10, OccurredAt: now.Add(time.Second)},
		},
	}
	for _, tc := range []struct {
		at    time.Time
		trend string
	}{
		{now, "improving"},
		{now.Add(time.Second), "declining"},
	} {
		got := RankAdaptiveProgress([]AdaptiveProgress{row}, "path", "subject", tc.at)
		if len(got) != 1 || got[0].Trend != tc.trend {
			t.Errorf("at %v want %s, got %+v", tc.at, tc.trend, got)
		}
	}
	row.LastEvidenceAt = now.Add(time.Second)
	if got := RankAdaptiveProgress([]AdaptiveProgress{row}, "path", "", now); len(got) != 1 || got[0].Mastery != 60 || got[0].Trend != "improving" {
		t.Errorf("future timestamp changed the stored skill or trend: %+v", got)
	}
	current := row
	current.SkillID = "current"
	current.Mastery = 95
	current.LastEvidenceAt = now
	got := RankAdaptiveProgress([]AdaptiveProgress{row, current}, "path", "", now)
	if len(got) != 2 || got[0].SkillID != "current" || got[1].SkillID != "skill" {
		t.Fatalf("current progress must take priority over future progress: %+v", got)
	}
}
