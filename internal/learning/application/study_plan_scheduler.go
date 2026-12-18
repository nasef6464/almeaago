package application

import (
	"context"
	"sort"
	"time"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func planWeekday(t time.Time) learning.StudyPlanWeekday {
	switch t.Weekday() {
	case time.Saturday:
		return learning.StudyPlanSaturday
	case time.Sunday:
		return learning.StudyPlanSunday
	case time.Monday:
		return learning.StudyPlanMonday
	case time.Tuesday:
		return learning.StudyPlanTuesday
	case time.Wednesday:
		return learning.StudyPlanWednesday
	case time.Thursday:
		return learning.StudyPlanThursday
	default:
		return learning.StudyPlanFriday
	}
}

func eligiblePlanDates(write learning.StudyPlanWrite) []string {
	start, _ := time.Parse("2006-01-02", write.StartDate)
	end, _ := time.Parse("2006-01-02", write.EndDate)
	off := map[learning.StudyPlanWeekday]struct{}{}
	for _, day := range write.OffDays {
		off[day] = struct{}{}
	}
	out := make([]string, 0, int(end.Sub(start)/(24*time.Hour))+1)
	for cursor := start; !cursor.After(end); cursor = cursor.AddDate(0, 0, 1) {
		if _, skip := off[planWeekday(cursor)]; skip {
			continue
		}
		out = append(out, cursor.Format("2006-01-02"))
	}
	return out
}

func planPhase(index, total int) learning.StudyPlanPhase {
	if total <= 2 {
		if index == total-1 {
			return learning.StudyPlanReview
		}
		return learning.StudyPlanPractice
	}
	if total <= 4 {
		if index == total-1 {
			return learning.StudyPlanReview
		}
		if index <= 1 {
			return learning.StudyPlanFoundation
		}
		return learning.StudyPlanPractice
	}
	ratio := float64(index+1) / float64(total)
	if ratio <= 0.55 {
		return learning.StudyPlanFoundation
	}
	if ratio <= 0.85 {
		return learning.StudyPlanPractice
	}
	return learning.StudyPlanReview
}

func addPlanMinutes(start string, minutes int) string {
	t, _ := time.Parse("15:04", start)
	t = t.Add(time.Duration(minutes) * time.Minute)
	return t.Format("15:04")
}

type planCandidate struct {
	itemType              learning.StudyPlanItemType
	subjectID             string
	lessonID              string
	courseID              string
	libraryItemID         string
	assessmentPlacementID string
	duration              int
	sortOrder             int
	completed             bool
	key                   string
}

func subjectRank(ids []string) map[string]int {
	out := make(map[string]int, len(ids))
	for i, id := range ids {
		out[id] = i
	}
	return out
}

func candidateTypeRank(phase learning.StudyPlanPhase, itemType learning.StudyPlanItemType) int {
	switch phase {
	case learning.StudyPlanFoundation:
		if itemType == learning.StudyPlanLesson {
			return 0
		}
		if itemType == learning.StudyPlanResource {
			return 1
		}
	case learning.StudyPlanPractice:
		if itemType == learning.StudyPlanAssessment {
			return 0
		}
		if itemType == learning.StudyPlanLesson {
			return 1
		}
	case learning.StudyPlanReview:
		if itemType == learning.StudyPlanAssessment {
			return 0
		}
		if itemType == learning.StudyPlanResource {
			return 1
		}
	}
	return 2
}

func (s *StudyPlanService) planCandidates(
	ctx context.Context,
	student string,
	write learning.StudyPlanWrite,
) ([]planCandidate, error) {
	if s.content == nil || s.assessments == nil {
		return nil, ErrForbidden
	}
	contentItems, err := s.content.ListStudyPlanResources(
		ctx, write.PathID, write.SubjectIDs, write.CourseIDs, studyPlanMaxCandidates,
	)
	if err != nil {
		return nil, err
	}
	assessmentItems, err := s.assessments.ListStudyPlanResources(
		ctx, student, write.PathID, write.SubjectIDs, write.CourseIDs, studyPlanMaxCandidates,
	)
	if err != nil {
		return nil, err
	}

	lessonRefs := make([]learning.StudyPlanLessonRef, 0, len(contentItems))
	for _, item := range contentItems {
		if item.Kind == content.StudyPlanLessonResource {
			lessonRefs = append(lessonRefs, learning.StudyPlanLessonRef{LessonID: item.ID, CourseID: item.CourseID})
		}
	}
	completedLessons, err := s.repo.CompletedStudyPlanLessons(ctx, student, lessonRefs)
	if err != nil {
		return nil, err
	}

	out := make([]planCandidate, 0, len(contentItems)+len(assessmentItems))
	for _, item := range contentItems {
		candidate := planCandidate{
			subjectID: item.SubjectID, courseID: item.CourseID, duration: item.DurationMinutes,
			sortOrder: item.SortOrder, key: string(item.Kind) + ":" + item.ID,
		}
		if item.Kind == content.StudyPlanLessonResource {
			candidate.itemType = learning.StudyPlanLesson
			candidate.lessonID = item.ID
			candidate.completed = completedLessons[item.ID+":"+item.CourseID]
		} else if item.Kind == content.StudyPlanLibraryResource {
			candidate.itemType = learning.StudyPlanResource
			candidate.libraryItemID = item.ID
		} else {
			continue
		}
		out = append(out, candidate)
	}
	for _, item := range assessmentItems {
		if write.SkipCompletedAssessments && item.Completed {
			continue
		}
		out = append(out, planCandidate{
			itemType: learning.StudyPlanAssessment, subjectID: item.SubjectID,
			courseID: item.CourseID, assessmentPlacementID: item.PlacementID,
			duration: item.DurationMinutes, sortOrder: item.SortOrder,
			completed: item.Completed, key: "assessment:" + item.PlacementID,
		})
	}
	return out, nil
}

func (s *StudyPlanService) generateItems(
	ctx context.Context,
	student string,
	write learning.StudyPlanWrite,
) ([]learning.StudyPlanItemSeed, error) {
	dates := eligiblePlanDates(write)
	if len(dates) == 0 {
		return nil, ErrInvalidInput
	}
	candidates, err := s.planCandidates(ctx, student, write)
	if err != nil {
		return nil, err
	}
	if len(candidates) == 0 {
		return []learning.StudyPlanItemSeed{}, nil
	}

	subjects := subjectRank(write.SubjectIDs)
	remaining := append([]planCandidate(nil), candidates...)
	items := make([]learning.StudyPlanItemSeed, 0, min(len(remaining), studyPlanMaxItems))
	globalOrder := 0
	// Match the source task ranking for each day and the final-day overflow.
	// Keep the original bounded candidate set and studyPlanMaxItems guard.
	rankRemaining := func(phase learning.StudyPlanPhase) {
		sort.SliceStable(remaining, func(i, j int) bool {
			if remaining[i].completed != remaining[j].completed {
				return !remaining[i].completed
			}
			ti := candidateTypeRank(phase, remaining[i].itemType)
			tj := candidateTypeRank(phase, remaining[j].itemType)
			if ti != tj {
				return ti < tj
			}
			ri, iok := subjects[remaining[i].subjectID]
			rj, jok := subjects[remaining[j].subjectID]
			if !iok {
				ri = 1 << 20
			}
			if !jok {
				rj = 1 << 20
			}
			if ri != rj {
				return ri < rj
			}
			if remaining[i].sortOrder != remaining[j].sortOrder {
				return remaining[i].sortOrder < remaining[j].sortOrder
			}
			return remaining[i].key < remaining[j].key
		})
	}
	for dayIndex, date := range dates {
		if len(remaining) == 0 || len(items) >= studyPlanMaxItems {
			break
		}
		phase := planPhase(dayIndex, len(dates))
		rankRemaining(phase)

		consumed := 0
		used := 0
		for len(remaining) > 0 && len(items) < studyPlanMaxItems {
			next := remaining[0]
			duration := next.duration
			if duration < 10 {
				duration = 10
			}
			if consumed > 0 && consumed+duration > write.DailyMinutes {
				break
			}
			items = append(items, learning.StudyPlanItemSeed{
				SubjectID: next.subjectID, ItemType: next.itemType, LessonID: next.lessonID,
				CourseID: next.courseID, LibraryItemID: next.libraryItemID,
				AssessmentPlacementID: next.assessmentPlacementID,
				ScheduledDate:         date, ScheduledTime: addPlanMinutes(write.PreferredStartTime, consumed),
				DurationMinutes: duration, Phase: phase, SortOrder: globalOrder,
			})
			globalOrder++
			consumed += duration
			remaining = remaining[1:]
			used++
			if consumed >= write.DailyMinutes || used >= 20 {
				break
			}
		}
	}
	// Legacy utils/studentPlanSchedule.ts never silently discards eligible
	// tasks when the requested date range is shorter than the task list:
	// remaining tasks are placed on the last eligible day in review phase.
	// Preserve the existing Go safety cap instead of generating unbounded rows.
	if len(remaining) > 0 && len(items) < studyPlanMaxItems {
		lastDate := dates[len(dates)-1]
		consumed := 0
		for _, item := range items {
			if item.ScheduledDate == lastDate {
				consumed += item.DurationMinutes
			}
		}
		rankRemaining(learning.StudyPlanReview)
		for _, next := range remaining {
			if len(items) >= studyPlanMaxItems {
				break
			}
			duration := next.duration
			if duration < 10 {
				duration = 10
			}
			items = append(items, learning.StudyPlanItemSeed{
				SubjectID: next.subjectID, ItemType: next.itemType, LessonID: next.lessonID,
				CourseID: next.courseID, LibraryItemID: next.libraryItemID,
				AssessmentPlacementID: next.assessmentPlacementID,
				ScheduledDate:         lastDate, ScheduledTime: addPlanMinutes(write.PreferredStartTime, consumed),
				DurationMinutes: duration, Phase: learning.StudyPlanReview, SortOrder: globalOrder,
			})
			globalOrder++
			consumed += duration
		}
	}
	return items, nil
}
