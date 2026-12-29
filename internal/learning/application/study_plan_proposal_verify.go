package application

import (
	"fmt"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// VerifyStudyPlanProposal independently validates the complete disposition
// and hard scheduling constraints without using the knapsack or its state.
// Actual authorization and source revisions must be checked again at use.
func VerifyStudyPlanProposal(w learning.StudyPlanWrite, a []StudyPlanActivitySnapshot, out StudyPlanProposal) error {
	w, err := planProposalInput(w, a)
	if err != nil {
		return err
	}
	if len(out.Scheduled)+len(out.Deferred) != len(a) || len(out.Scheduled) > studyPlanMaxItems {
		return fmt.Errorf("study plan proposal disposition count mismatch")
	}
	source := map[string]StudyPlanActivitySnapshot{}
	for _, c := range a {
		source[c.ID] = c
	}
	dates := eligiblePlanDates(w)
	allowed := map[string]bool{}
	for _, date := range dates {
		allowed[date] = true
	}
	base := proposalStartMinute(w)
	days := map[string]struct{ used, items int }{}
	seen := map[string]bool{}
	placed := map[string]string{}
	totalMinutes, totalPriority := 0, 0
	previousDate := ""
	for i, s := range out.Scheduled {
		c, ok := source[s.ActivityID]
		item := s.Item
		if !ok || seen[s.ActivityID] || c.Revision != s.Revision || !allowed[item.ScheduledDate] || item.ScheduledDate < previousDate || item.SortOrder != i {
			return fmt.Errorf("invalid study plan scheduled disposition")
		}
		original := item
		original.ScheduledDate = ""
		original.ScheduledTime = ""
		original.SortOrder = 0
		if w.SkipCompletedAssessments && c.Item.ItemType == learning.StudyPlanAssessment && c.Completed {
			return fmt.Errorf("completed assessment cannot be scheduled")
		}
		if original != c.Item {
			return fmt.Errorf("study plan proposal changed pinned activity")
		}
		tm, err := time.Parse("15:04", item.ScheduledTime)
		if err != nil || tm.Format("15:04") != item.ScheduledTime {
			return fmt.Errorf("invalid study plan scheduled time")
		}
		day := days[item.ScheduledDate]
		minute := tm.Hour()*60 + tm.Minute()
		if minute != base+day.used || minute+item.DurationMinutes > 1440 || day.used+item.DurationMinutes > w.DailyMinutes || day.items >= planProposalMaxDayItems {
			return fmt.Errorf("study plan proposal exceeds daily capacity or overlaps")
		}
		for _, id := range c.BeforeActivityIDs {
			if placed[id] == "" || placed[id] >= item.ScheduledDate {
				return fmt.Errorf("study plan proposal predecessor must be on an earlier day")
			}
		}
		day.used += item.DurationMinutes
		day.items++
		days[item.ScheduledDate] = day
		seen[s.ActivityID] = true
		placed[s.ActivityID] = item.ScheduledDate
		previousDate = item.ScheduledDate
		totalMinutes += item.DurationMinutes
		totalPriority += c.Priority
	}
	for _, d := range out.Deferred {
		c, ok := source[d.ActivityID]
		if !ok || seen[d.ActivityID] || c.Revision != d.Revision {
			return fmt.Errorf("invalid deferred activity")
		}
		seen[d.ActivityID] = true
		expected := PlanDeferredCapacity
		predecessorMissing := false
		for _, id := range c.BeforeActivityIDs {
			if placed[id] == "" {
				predecessorMissing = true
			}
		}
		switch {
		case w.SkipCompletedAssessments && c.Item.ItemType == learning.StudyPlanAssessment && c.Completed:
			expected = PlanDeferredCompleted
		case len(dates) == 0:
			expected = PlanDeferredNoDays
		case c.Item.DurationMinutes > w.DailyMinutes || base+c.Item.DurationMinutes > 1440:
			expected = PlanDeferredOversized
		case predecessorMissing:
			expected = PlanDeferredPrerequisite
		case len(out.Scheduled) == studyPlanMaxItems:
			expected = PlanDeferredItemLimit
		}
		if d.Reason != expected {
			return fmt.Errorf("incorrect study plan deferral reason")
		}
	}
	if totalMinutes != out.TotalMinutes || totalPriority != out.TotalPriority {
		return fmt.Errorf("study plan proposal totals mismatch")
	}
	return nil
}
