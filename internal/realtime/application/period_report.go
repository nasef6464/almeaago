package application

import (
	"context"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
	"strings"
)

func (s *Service) PeriodReport(ctx context.Context, actor identity.User, f realtime.PeriodReportFilter) (realtime.PeriodReport, error) {
	f.SchoolID = strings.TrimSpace(f.SchoolID)
	f.ClassID = strings.TrimSpace(f.ClassID)
	f.SubjectID = strings.TrimSpace(f.SubjectID)
	f.StudentID = strings.ToLower(strings.TrimSpace(f.StudentID))
	if !sessionSchoolUUIDPattern.MatchString(f.SchoolID) ||
		(f.ClassID != "" && !sessionSchoolUUIDPattern.MatchString(f.ClassID)) ||
		(f.SubjectID != "" && !sessionSchoolUUIDPattern.MatchString(f.SubjectID)) ||
		(f.StudentID != "" && !sessionSchoolUUIDPattern.MatchString(f.StudentID)) ||
		(f.Days != 30 && f.Days != 60) || f.Page < 1 || f.Page > 1000 {
		return realtime.PeriodReport{}, ErrInvalidInput
	}
	f.ActorID = actor.ID
	switch {
	case actor.HasRole(identity.RoleAdmin):
		f.Role = "admin"
	case actor.HasRole(identity.RoleSupervisor):
		f.Role = "supervisor"
	case actor.HasRole(identity.RoleSchoolAdmin):
		f.Role = "school_admin"
		allowed, err := s.directorIndividualPermission(ctx, actor.ID, f.SchoolID)
		if err != nil {
			return realtime.PeriodReport{}, err
		}
		if !allowed {
			return realtime.PeriodReport{}, ErrForbidden
		}
		enabled, err := s.moduleEnabled(ctx, f.SchoolID)
		if err != nil {
			return realtime.PeriodReport{}, err
		}
		if !enabled {
			return realtime.PeriodReport{}, ErrForbidden
		}
		visible, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, f.SchoolID, f.ClassID)
		if err != nil {
			return realtime.PeriodReport{}, err
		}
		if !visible {
			return realtime.PeriodReport{}, ErrForbidden
		}
	case actor.HasRole(identity.RoleTeacher):
		f.Role = "teacher"
	default:
		return realtime.PeriodReport{}, ErrForbidden
	}
	return s.repo.PeriodReport(ctx, f)
}
