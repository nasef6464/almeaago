package domain

import (
	"errors"
	"sort"
	"strings"
	"time"
	_ "time/tzdata"
)

var ErrInvalidLearningReminderPolicy = errors.New("invalid learning reminder policy")

// LearningReminderPolicy records an account's explicit preference only.
// No sender or scheduler consumes this policy.
type LearningReminderPolicy struct {
	Enabled          bool   `json:"enabled"`
	Timezone         string `json:"timezone"`
	Days             []int  `json:"days"`
	MinuteOfDay      int    `json:"minuteOfDay"`
	QuietStartMinute int    `json:"quietStartMinute"`
	QuietEndMinute   int    `json:"quietEndMinute"`
	MaxPerWeek       int    `json:"maxPerWeek"`
	Revision         int    `json:"revision"`
}

func DefaultLearningReminderPolicy() LearningReminderPolicy {
	return LearningReminderPolicy{Timezone: "Asia/Riyadh", Days: []int{1, 3}, MinuteOfDay: 1020, QuietStartMinute: 1320, QuietEndMinute: 480, MaxPerWeek: 2}
}

func normalizeReminderPolicy(p LearningReminderPolicy) (LearningReminderPolicy, *time.Location, error) {
	validMinute := func(v int) bool { return v >= 0 && v < 1440 }
	if p.Timezone == "" || p.Timezone == "Local" || len(p.Timezone) > 64 || strings.TrimSpace(p.Timezone) != p.Timezone ||
		p.MaxPerWeek < 1 || p.MaxPerWeek > 3 || len(p.Days) < 1 || len(p.Days) > p.MaxPerWeek ||
		!validMinute(p.MinuteOfDay) || !validMinute(p.QuietStartMinute) || !validMinute(p.QuietEndMinute) ||
		p.QuietStartMinute == p.QuietEndMinute || inQuietHours(p.MinuteOfDay, p.QuietStartMinute, p.QuietEndMinute) {
		return p, nil, ErrInvalidLearningReminderPolicy
	}
	loc, err := time.LoadLocation(p.Timezone)
	if err != nil {
		return p, nil, ErrInvalidLearningReminderPolicy
	}
	p.Days = append([]int(nil), p.Days...)
	sort.Ints(p.Days)
	for i, day := range p.Days {
		if day < 1 || day > 7 || (i > 0 && day == p.Days[i-1]) {
			return p, nil, ErrInvalidLearningReminderPolicy
		}
	}
	return p, loc, nil
}

func NormalizeLearningReminderPolicy(p LearningReminderPolicy) (LearningReminderPolicy, error) {
	out, _, err := normalizeReminderPolicy(p)
	return out, err
}

func inQuietHours(minute, start, end int) bool {
	if start < end {
		return minute >= start && minute < end
	}
	return minute >= start || minute < end
}

// LearningReminderOccurrences previews one unique wall-clock slot per local day,
// limited to the next seven calendar dates and the configured weekly maximum.
// Nonexistent DST times are skipped. An ambiguous time yields only one slot.
func LearningReminderOccurrences(p LearningReminderPolicy, now time.Time) ([]time.Time, error) {
	p, loc, err := normalizeReminderPolicy(p)
	if err != nil {
		return nil, err
	}
	out := make([]time.Time, 0, p.MaxPerWeek)
	if !p.Enabled {
		return out, nil
	}
	local := now.In(loc)
	for offset := 0; offset < 7 && len(out) < p.MaxPerWeek; offset++ {
		day := local.AddDate(0, 0, offset)
		weekday := (int(day.Weekday())+6)%7 + 1
		idx := sort.SearchInts(p.Days, weekday)
		if idx == len(p.Days) || p.Days[idx] != weekday {
			continue
		}
		at := time.Date(day.Year(), day.Month(), day.Day(), p.MinuteOfDay/60, p.MinuteOfDay%60, 0, 0, loc)
		if at.Year() != day.Year() || at.Month() != day.Month() || at.Day() != day.Day() || at.Hour()*60+at.Minute() != p.MinuteOfDay || !at.After(now) {
			continue
		}
		out = append(out, at.UTC())
	}
	return out, nil
}
