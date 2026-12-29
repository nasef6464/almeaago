package application

import (
	"context"
	"fmt"
	"slices"
	"sort"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

const (
	planProposalMaxCandidates = 2 * studyPlanMaxCandidates
	planProposalMaxDayItems   = 20
	planProposalMaxPriority   = 1000000
	planProposalBudget        = 2 * time.Second
)

// StudyPlanActivitySnapshot is supplied only by the authorized application
// boundary, not a client. Revision identifies the approved immutable source
// snapshot; priority is a verified policy value, not a predicted score.
type StudyPlanActivitySnapshot struct {
	ID, Revision, PathID string
	Item                 learning.StudyPlanItemSeed
	Priority             int
	// Completion evidence is required for assessment candidates when skipping completed tests.
	CompletionKnown, Completed bool
	// BeforeActivityIDs are required predecessor activities in this proposal.
	// Scheduling a predecessor does not establish that learning was completed.
	BeforeActivityIDs []string
}
type StudyPlanScheduledActivity struct {
	ActivityID, Revision string
	Item                 learning.StudyPlanItemSeed
}
type StudyPlanDeferredReason string

const (
	PlanDeferredCompleted    StudyPlanDeferredReason = "completed_assessment"
	PlanDeferredNoDays       StudyPlanDeferredReason = "no_eligible_days"
	PlanDeferredOversized    StudyPlanDeferredReason = "exceeds_daily_window"
	PlanDeferredPrerequisite StudyPlanDeferredReason = "predecessor_not_scheduled"
	PlanDeferredItemLimit    StudyPlanDeferredReason = "item_limit"
	PlanDeferredCapacity     StudyPlanDeferredReason = "remaining_capacity"
)

type StudyPlanDeferredActivity struct {
	ActivityID, Revision string
	Reason               StudyPlanDeferredReason
}
type StudyPlanProposal struct {
	Scheduled                   []StudyPlanScheduledActivity
	Deferred                    []StudyPlanDeferredActivity
	TotalMinutes, TotalPriority int
}

func planProposalInput(w learning.StudyPlanWrite, a []StudyPlanActivitySnapshot) (learning.StudyPlanWrite, error) {
	w, err := normalizeStudyPlanWrite(w)
	if err != nil {
		return w, err
	}
	if len(a) > planProposalMaxCandidates {
		return w, fmt.Errorf("too many study plan proposal candidates")
	}
	byID := map[string]StudyPlanActivitySnapshot{}
	targets := map[[3]string]bool{}
	for _, c := range a {
		item := c.Item
		if c.ID == "" || c.Revision == "" || c.PathID != w.PathID || c.Priority < 1 || c.Priority > planProposalMaxPriority || item.DurationMinutes < 10 || item.DurationMinutes > 10080 ||
			item.SubjectID == "" || len(w.SubjectIDs) > 0 && !slices.Contains(w.SubjectIDs, item.SubjectID) ||
			item.CourseID != "" && len(w.CourseIDs) > 0 && !slices.Contains(w.CourseIDs, item.CourseID) ||
			item.ScheduledDate != "" || item.ScheduledTime != "" || item.SortOrder != 0 ||
			len(c.BeforeActivityIDs) > planProposalMaxCandidates {
			return w, fmt.Errorf("invalid study plan activity snapshot")
		}
		if _, ok := byID[c.ID]; ok {
			return w, fmt.Errorf("duplicate study plan activity ID")
		}
		switch item.Phase {
		case learning.StudyPlanFoundation, learning.StudyPlanPractice, learning.StudyPlanReview:
		default:
			return w, fmt.Errorf("invalid study plan activity phase")
		}
		var target [3]string
		switch item.ItemType {
		case learning.StudyPlanLesson:
			if item.LessonID == "" || item.CourseID == "" || item.LibraryItemID != "" || item.AssessmentPlacementID != "" {
				return w, fmt.Errorf("invalid lesson target")
			}
			target = [3]string{"lesson", item.LessonID, item.CourseID}
		case learning.StudyPlanResource:
			if item.LessonID != "" || item.CourseID != "" || item.LibraryItemID == "" || item.AssessmentPlacementID != "" {
				return w, fmt.Errorf("invalid resource target")
			}
			target = [3]string{"resource", item.LibraryItemID, ""}
		case learning.StudyPlanAssessment:
			if w.SkipCompletedAssessments && !c.CompletionKnown {
				return w, fmt.Errorf("missing assessment completion evidence")
			}
			if item.LessonID != "" || item.LibraryItemID != "" || item.AssessmentPlacementID == "" {
				return w, fmt.Errorf("invalid assessment target")
			}
			target = [3]string{"assessment", item.AssessmentPlacementID, ""}
		default:
			return w, fmt.Errorf("invalid study plan item type")
		}
		if targets[target] {
			return w, fmt.Errorf("duplicate study plan activity target")
		}
		targets[target] = true
		byID[c.ID] = c
	}
	// Validate the bounded predecessor graph, including dangling and duplicate edges.
	marks := map[string]uint8{}
	var visit func(string) error
	visit = func(id string) error {
		if marks[id] == 1 {
			return fmt.Errorf("cyclic study plan predecessor graph")
		}
		if marks[id] == 2 {
			return nil
		}
		c, ok := byID[id]
		if !ok {
			return fmt.Errorf("unknown study plan predecessor")
		}
		marks[id] = 1
		seen := map[string]bool{}
		for _, before := range c.BeforeActivityIDs {
			if seen[before] {
				return fmt.Errorf("duplicate study plan predecessor")
			}
			seen[before] = true
			if err := visit(before); err != nil {
				return err
			}
		}
		marks[id] = 2
		return nil
	}
	for _, c := range a {
		if err := visit(c.ID); err != nil {
			return w, err
		}
	}
	return w, nil
}

func proposalStartMinute(w learning.StudyPlanWrite) int {
	t, _ := time.Parse("15:04", w.PreferredStartTime)
	return t.Hour()*60 + t.Minute()
}

// ProposeStudyPlan is explicit opt-in/shadow only. It solves a bounded
// 0/1 knapsack per eligible day; longer activities are explicitly deferred,
// not truncated to storage limits. The rolling horizon is a heuristic, not a
// claimed globally optimal plan. No writes, access grants or grading occur.
func ProposeStudyPlan(ctx context.Context, w learning.StudyPlanWrite, a []StudyPlanActivitySnapshot) (StudyPlanProposal, error) {
	ctx, cancel := context.WithTimeout(ctx, planProposalBudget)
	defer cancel()
	if err := ctx.Err(); err != nil {
		return StudyPlanProposal{}, err
	}
	w, err := planProposalInput(w, a)
	if err != nil {
		return StudyPlanProposal{}, err
	}
	dates := eligiblePlanDates(w)
	start := proposalStartMinute(w)
	capacity := min(w.DailyMinutes, 1440-start)
	ordered := append([]StudyPlanActivitySnapshot(nil), a...)
	sort.Slice(ordered, func(i, j int) bool {
		if ordered[i].Priority != ordered[j].Priority {
			return ordered[i].Priority > ordered[j].Priority
		}
		return ordered[i].ID < ordered[j].ID
	})
	selected := map[string]bool{}
	out := StudyPlanProposal{}
	for _, date := range dates {
		if err := ctx.Err(); err != nil {
			return StudyPlanProposal{}, err
		}
		slots := min(planProposalMaxDayItems, studyPlanMaxItems-len(out.Scheduled), capacity/10)
		if slots == 0 || len(selected) == len(ordered) {
			break
		}
		ready := make([]StudyPlanActivitySnapshot, 0, len(ordered))
		for _, c := range ordered {
			if selected[c.ID] || c.Item.DurationMinutes > capacity || (w.SkipCompletedAssessments && c.Item.ItemType == learning.StudyPlanAssessment && c.Completed) {
				continue
			}
			if allPlanPredecessorsSelected(c, selected) {
				ready = append(ready, c)
			}
		}
		if len(ready) == 0 {
			break
		}
		pick, err := planDayKnapsack(ctx, ready, capacity, slots)
		if err != nil {
			return StudyPlanProposal{}, err
		}
		used := 0
		for _, c := range pick {
			item := c.Item
			item.ScheduledDate = date
			item.ScheduledTime = fmt.Sprintf("%02d:%02d", (start+used)/60, (start+used)%60)
			item.SortOrder = len(out.Scheduled)
			out.Scheduled = append(out.Scheduled, StudyPlanScheduledActivity{ActivityID: c.ID, Revision: c.Revision, Item: item})
			used += item.DurationMinutes
			out.TotalMinutes += item.DurationMinutes
			out.TotalPriority += c.Priority
			selected[c.ID] = true
		}
	}
	for _, c := range ordered {
		if selected[c.ID] {
			continue
		}
		reason := PlanDeferredCapacity
		switch {
		case w.SkipCompletedAssessments && c.Item.ItemType == learning.StudyPlanAssessment && c.Completed:
			reason = PlanDeferredCompleted
		case len(dates) == 0:
			reason = PlanDeferredNoDays
		case c.Item.DurationMinutes > capacity:
			reason = PlanDeferredOversized
		case !allPlanPredecessorsSelected(c, selected):
			reason = PlanDeferredPrerequisite
		case len(out.Scheduled) >= studyPlanMaxItems:
			reason = PlanDeferredItemLimit
		}
		out.Deferred = append(out.Deferred, StudyPlanDeferredActivity{ActivityID: c.ID, Revision: c.Revision, Reason: reason})
	}
	if err := ctx.Err(); err != nil {
		return StudyPlanProposal{}, err
	}
	if err := VerifyStudyPlanProposal(w, a, out); err != nil {
		return StudyPlanProposal{}, fmt.Errorf("study plan proposal verifier: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return StudyPlanProposal{}, err
	}
	return out, nil
}

func allPlanPredecessorsSelected(c StudyPlanActivitySnapshot, selected map[string]bool) bool {
	for _, id := range c.BeforeActivityIDs {
		if !selected[id] {
			return false
		}
	}
	return true
}

// Exact daily knapsack (priority maximum, then more activities, then lower
// duration). Candidate order breaks remaining ties deterministically.
func planDayKnapsack(ctx context.Context, ready []StudyPlanActivitySnapshot, capacity, slots int) ([]StudyPlanActivitySnapshot, error) {
	width := capacity + 1
	states := (slots + 1) * width
	values := make([]int, states)
	for i := 1; i < len(values); i++ {
		values[i] = -1
	}
	take := make([]uint64, (len(ready)*states+63)/64)
	for i, c := range ready {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		d := c.Item.DurationMinutes
		for n := min(i+1, slots); n > 0; n-- {
			for m := capacity; m >= d; m-- {
				index := n*width + m
				from := values[(n-1)*width+m-d]
				if from >= 0 && from+c.Priority > values[index] {
					values[index] = from + c.Priority
					bit := i*states + index
					take[bit/64] |= uint64(1) << (bit % 64)
				}
			}
		}
	}
	best, n, m := 0, 0, 0
	for count := 1; count <= slots; count++ {
		for minutes := 0; minutes <= capacity; minutes++ {
			value := values[count*width+minutes]
			if value > best || value == best && count > n {
				best, n, m = value, count, minutes
			}
		}
	}
	pick := make([]StudyPlanActivitySnapshot, 0, n)
	for i := len(ready) - 1; i >= 0 && n > 0; i-- {
		bit := i*states + n*width + m
		if take[bit/64]&(uint64(1)<<(bit%64)) != 0 {
			c := ready[i]
			pick = append(pick, c)
			n--
			m -= c.Item.DurationMinutes
		}
	}
	slices.Reverse(pick)
	return pick, nil
}
