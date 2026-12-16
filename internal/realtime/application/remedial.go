package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) ScheduleRemedial(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	input ScheduleRemedialInput,
) (realtime.RemedialSchedule, error) {
	title := strings.TrimSpace(input.Title)
	if len([]rune(title)) < 2 || len([]rune(title)) > 240 {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	scheduledAt, err := parseScheduledAt(input.ScheduledAt)
	if err != nil {
		return realtime.RemedialSchedule{}, err
	}
	duration := input.DurationMinutes
	if duration == 0 {
		duration = 45
	}
	if duration < 15 || duration > 180 {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	provider := input.Provider
	if provider == "" {
		provider = realtime.RemedialInternal
	}
	if !realtime.ValidRemedialProvider(provider) {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	meetingURL := strings.TrimSpace(input.MeetingURL)
	if len(meetingURL) > 500 || !validMeetingURL(meetingURL) {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	skillID := strings.TrimSpace(input.SkillID)
	if skillID != "" && !sessionSchoolUUIDPattern.MatchString(skillID) {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	skillName := strings.TrimSpace(input.SkillName)
	if len([]rune(skillName)) > 240 {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	targets := make([]string, 0, len(input.TargetStudentIDs))
	seenTargets := map[string]struct{}{}
	for _, id := range input.TargetStudentIDs {
		trimmed := strings.TrimSpace(id)
		if !sessionSchoolUUIDPattern.MatchString(trimmed) {
			return realtime.RemedialSchedule{}, ErrInvalidInput
		}
		if _, dup := seenTargets[trimmed]; !dup {
			seenTargets[trimmed] = struct{}{}
			targets = append(targets, trimmed)
		}
	}

	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.RemedialSchedule{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.RemedialSchedule{}, err
	}
	if len(targets) > 0 {
		if s.org == nil {
			return realtime.RemedialSchedule{}, ErrUnavailable
		}
		roster, err := s.org.SmartClassroomRoster(ctx, session.SchoolID, session.ClassID)
		if err != nil {
			return realtime.RemedialSchedule{}, err
		}
		allowed := make(map[string]struct{}, len(roster))
		for _, studentID := range roster {
			allowed[studentID] = struct{}{}
		}
		for _, studentID := range targets {
			if _, ok := allowed[studentID]; !ok {
				return realtime.RemedialSchedule{}, ErrInvalidInput
			}
		}
	}

	return s.repo.CreateRemedialSchedule(ctx, realtime.CreateRemedialScheduleRecord{
		SourceSessionID:  session.ID,
		SchoolID:         session.SchoolID,
		ClassID:          session.ClassID,
		SubjectID:        session.SubjectID,
		TeacherID:        actor.ID,
		SkillID:          skillID,
		SkillName:        skillName,
		Title:            title,
		ScheduledAt:      scheduledAt,
		DurationMinutes:  duration,
		Provider:         provider,
		MeetingURL:       meetingURL,
		TargetStudentIDs: targets,
	})
}

func (s *Service) RemedialSchedules(
	ctx context.Context,
	actor identity.User,
	schoolID, sessionID string,
) ([]realtime.RemedialSchedule, error) {
	if !actor.HasRole(identity.RoleTeacher) &&
		!actor.HasRole(identity.RoleAdmin) &&
		!actor.HasRole(identity.RoleSupervisor) &&
		!actor.HasRole(identity.RoleSchoolAdmin) {
		return nil, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if schoolID != "" && !sessionSchoolUUIDPattern.MatchString(schoolID) {
		return nil, ErrInvalidInput
	}
	sessionID = strings.TrimSpace(sessionID)
	if sessionID != "" && !sessionSchoolUUIDPattern.MatchString(sessionID) {
		return nil, ErrInvalidInput
	}
	const limit = 50
	switch {
	case actor.HasRole(identity.RoleAdmin):
		return s.repo.ListAllRemedialSchedules(ctx, schoolID, sessionID, limit)
	case actor.HasRole(identity.RoleSupervisor):
		if schoolID != "" {
			if s.org == nil {
				return nil, ErrUnavailable
			}
			ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, schoolID, "")
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
		}
		return s.repo.ListSupervisorRemedialSchedules(ctx, actor.ID, schoolID, sessionID, limit)
	case actor.HasRole(identity.RoleSchoolAdmin):
		if schoolID != "" {
			if s.org == nil {
				return nil, ErrUnavailable
			}
			ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, schoolID, "")
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
		}
		return s.repo.ListSchoolAdminRemedialSchedules(ctx, actor.ID, schoolID, sessionID, limit)
	case actor.HasRole(identity.RoleTeacher):
		return s.repo.ListTeacherRemedialSchedules(ctx, actor.ID, schoolID, sessionID, limit)
	default:
		return nil, ErrForbidden
	}
}
