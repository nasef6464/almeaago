package application

import (
	"context"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
	"strings"
)

func (s *Service) StaffSessionHistory(ctx context.Context, actor identity.User, f realtime.SessionHistoryFilter) (realtime.SessionHistoryPage, error) {
	f.SchoolID = strings.TrimSpace(f.SchoolID)
	f.ClassID = strings.TrimSpace(f.ClassID)
	f.SubjectID = strings.TrimSpace(f.SubjectID)
	if !sessionSchoolUUIDPattern.MatchString(f.SchoolID) || (f.ClassID != "" && !sessionSchoolUUIDPattern.MatchString(f.ClassID)) || (f.SubjectID != "" && !sessionSchoolUUIDPattern.MatchString(f.SubjectID)) || f.Page < 1 || f.Page > 1000 || (f.Days != 0 && f.Days != 1 && f.Days != 7 && f.Days != 30 && f.Days != 60) {
		return realtime.SessionHistoryPage{}, ErrInvalidInput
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
			return realtime.SessionHistoryPage{}, err
		}
		if !allowed {
			return realtime.SessionHistoryPage{}, ErrForbidden
		}
	case actor.HasRole(identity.RoleTeacher):
		f.Role = "teacher"
	default:
		return realtime.SessionHistoryPage{}, ErrForbidden
	}
	if f.Role == "supervisor" || f.Role == "school_admin" {
		allowed, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, f.SchoolID, f.ClassID)
		if err != nil {
			return realtime.SessionHistoryPage{}, err
		}
		if !allowed {
			return realtime.SessionHistoryPage{}, ErrForbidden
		}
	}
	return s.repo.StaffSessionHistory(ctx, f)
}
