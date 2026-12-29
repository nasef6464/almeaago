package domain

import (
	"testing"
	"time"
)

func TestLearningReminderPolicyValidationAndPreview(t *testing.T) {
	p := DefaultLearningReminderPolicy()
	if p.Enabled || p.Revision != 0 {
		t.Fatal("default must be off")
	}
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	if got, err := LearningReminderOccurrences(p, now); err != nil || len(got) != 0 {
		t.Fatalf("disabled: %v %v", got, err)
	}
	p.Enabled = true
	got, err := LearningReminderOccurrences(p, now)
	if err != nil || len(got) != 2 || !got[0].Equal(time.Date(2026, 12, 28, 14, 0, 0, 0, time.UTC)) {
		t.Fatalf("preview: %v %v", got, err)
	}
	for _, modify := range []func(*LearningReminderPolicy){
		func(p *LearningReminderPolicy) { p.Days = []int{1, 1} },
		func(p *LearningReminderPolicy) { p.MaxPerWeek = 1 },
		func(p *LearningReminderPolicy) { p.MinuteOfDay = 60 },
		func(p *LearningReminderPolicy) { p.Timezone = "Local" },
		func(p *LearningReminderPolicy) { p.QuietEndMinute = p.QuietStartMinute },
	} {
		invalid := p
		modify(&invalid)
		if _, err := LearningReminderOccurrences(invalid, now); err == nil {
			t.Fatal("accepted invalid policy")
		}
	}
}

func TestLearningReminderDSTSlotIsSkippedOrUnique(t *testing.T) {
	p := DefaultLearningReminderPolicy()
	p.Enabled = true
	p.Timezone = "America/New_York"
	p.Days = []int{7}
	p.MaxPerWeek = 1
	p.QuietEndMinute = 60
	p.MinuteOfDay = 150
	got, err := LearningReminderOccurrences(p, time.Date(2026, 3, 7, 12, 0, 0, 0, time.UTC))
	if err != nil || len(got) != 0 {
		t.Fatalf("nonexistent wall time: %v %v", got, err)
	}
	p.MinuteOfDay = 90
	got, err = LearningReminderOccurrences(p, time.Date(2026, 10, 31, 12, 0, 0, 0, time.UTC))
	if err != nil || len(got) != 1 {
		t.Fatalf("ambiguous wall time should yield one slot: %v %v", got, err)
	}
}
