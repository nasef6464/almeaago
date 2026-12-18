package application

import (
	"context"
	"strings"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func uniquePlanIDs(values []string, max int) ([]string, error) {
	if len(values) > max {
		return nil, ErrInvalidInput
	}
	seen := map[string]struct{}{}
	out := make([]string, 0, len(values))
	for _, raw := range values {
		value := strings.TrimSpace(raw)
		if value == "" {
			return nil, ErrInvalidInput
		}
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	return out, nil
}

func normalizeStudyPlanWrite(write learning.StudyPlanWrite) (learning.StudyPlanWrite, error) {
	write.Name = strings.TrimSpace(write.Name)
	write.PathID = strings.TrimSpace(write.PathID)
	write.StartDate = strings.TrimSpace(write.StartDate)
	write.EndDate = strings.TrimSpace(write.EndDate)
	write.PreferredStartTime = strings.TrimSpace(write.PreferredStartTime)
	if write.Name == "" || len(write.Name) > 160 || write.PathID == "" {
		return write, ErrInvalidInput
	}
	var err error
	write.SubjectIDs, err = uniquePlanIDs(write.SubjectIDs, studyPlanMaxSubjects)
	if err != nil {
		return write, err
	}
	write.CourseIDs, err = uniquePlanIDs(write.CourseIDs, studyPlanMaxCourses)
	if err != nil {
		return write, err
	}
	start, err := time.Parse("2006-01-02", write.StartDate)
	if err != nil {
		return write, ErrInvalidInput
	}
	end, err := time.Parse("2006-01-02", write.EndDate)
	if err != nil || end.Before(start) || end.Sub(start) > studyPlanMaxDays*24*time.Hour {
		return write, ErrInvalidInput
	}
	if write.DailyMinutes == 0 {
		write.DailyMinutes = 90
	}
	if write.DailyMinutes < 15 || write.DailyMinutes > 240 {
		return write, ErrInvalidInput
	}
	if write.PreferredStartTime == "" {
		write.PreferredStartTime = "17:00"
	}
	if _, err = time.Parse("15:04", write.PreferredStartTime); err != nil {
		return write, ErrInvalidInput
	}
	if write.Status == "" {
		write.Status = learning.StudyPlanActive
	}
	if !learning.ValidStudyPlanStatus(write.Status) {
		return write, ErrInvalidInput
	}
	offSeen := map[learning.StudyPlanWeekday]struct{}{}
	offDays := make([]learning.StudyPlanWeekday, 0, len(write.OffDays))
	for _, day := range write.OffDays {
		if !learning.ValidStudyPlanWeekday(day) {
			return write, ErrInvalidInput
		}
		if _, ok := offSeen[day]; ok {
			continue
		}
		offSeen[day] = struct{}{}
		offDays = append(offDays, day)
	}
	if len(offDays) >= 7 {
		return write, ErrInvalidInput
	}
	write.OffDays = offDays
	return write, nil
}

func (s *StudyPlanService) validatePlanScope(ctx context.Context, write learning.StudyPlanWrite) error {
	if s.taxonomy == nil || s.content == nil {
		return ErrForbidden
	}
	ok, err := s.taxonomy.ValidateStudyPlanScope(ctx, write.PathID, write.SubjectIDs)
	if err != nil {
		return err
	}
	if !ok {
		return ErrInvalidInput
	}
	ok, err = s.content.ValidateStudyPlanCourses(ctx, write.PathID, write.SubjectIDs, write.CourseIDs)
	if err != nil {
		return err
	}
	if !ok {
		return ErrInvalidInput
	}
	return nil
}
