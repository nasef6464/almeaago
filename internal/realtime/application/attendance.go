package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) Attendance(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.AttendanceSnapshot, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.AttendanceSnapshot{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.AttendanceSnapshot{}, err
	}
	if s.org == nil {
		return realtime.AttendanceSnapshot{}, ErrUnavailable
	}
	var roster []org.ClassroomRosterStudent
	// The controlling teacher and platform admin already have individual roster
	// access. Monitoring-only school roles retain the prior ID-only projection.
	if actor.HasRole(identity.RoleAdmin) || (actor.HasRole(identity.RoleTeacher) && actor.ID == session.TeacherID) {
		roster, err = s.org.SmartClassroomRosterWithNames(ctx, session.SchoolID, session.ClassID)
	} else {
		var ids []string
		ids, err = s.org.SmartClassroomRoster(ctx, session.SchoolID, session.ClassID)
		for _, id := range ids {
			roster = append(roster, org.ClassroomRosterStudent{StudentID: id})
		}
	}
	if err != nil {
		return realtime.AttendanceSnapshot{}, err
	}
	participants, err := s.repo.Participants(ctx, session.ID)
	if err != nil {
		return realtime.AttendanceSnapshot{}, err
	}
	byStudent := make(map[string]realtime.Participant, len(participants))
	for _, participant := range participants {
		byStudent[participant.StudentID] = participant
	}
	out := realtime.AttendanceSnapshot{
		SessionID: session.ID,
		Expected:  len(roster),
		Rows:      make([]realtime.AttendanceRow, 0, len(roster)),
	}
	for _, student := range roster {
		participant, exists := byStudent[student.StudentID]
		row := realtime.AttendanceRow{StudentID: student.StudentID, StudentName: student.Name, AttendanceStatus: realtime.AttendanceAbsent}
		if exists {
			row.JoinedAt = participant.JoinedAt
			row.JoinedMethod = participant.JoinedMethod
			row.AttendanceStatus = participant.AttendanceStatus
			row.AttendanceOverriddenBy = participant.AttendanceOverriddenBy
			row.AttendanceOverriddenAt = participant.AttendanceOverriddenAt
			if participant.JoinedAt != nil {
				out.Joined++
			}
		}
		switch row.AttendanceStatus {
		case realtime.AttendancePresent:
			out.Present++
		case realtime.AttendanceLate:
			out.Late++
		case realtime.AttendanceExcused:
			out.Excused++
		default:
			out.Absent++
		}
		out.Rows = append(out.Rows, row)
	}
	return out, nil
}

func (s *Service) SetAttendance(
	ctx context.Context,
	actor identity.User,
	sessionID, studentID string,
	status realtime.AttendanceStatus,
) (realtime.Participant, error) {
	studentID = strings.TrimSpace(studentID)
	if !realtime.ValidAttendanceStatus(status) || studentID == "" {
		return realtime.Participant{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Participant{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Participant{}, err
	}
	if session.Status == realtime.SessionEnded || session.Status == realtime.SessionArchived {
		return realtime.Participant{}, ErrConflict
	}
	if s.org == nil {
		return realtime.Participant{}, ErrUnavailable
	}
	allowed, err := s.org.CanStudentJoinSmartClassroom(ctx, studentID, session.SchoolID, session.ClassID)
	if err != nil {
		return realtime.Participant{}, err
	}
	if !allowed {
		return realtime.Participant{}, ErrForbidden
	}
	out, err := s.repo.SetAttendance(ctx, session.ID, studentID, actor.ID, status)
	if err == nil {
		s.emit(ctx, "attendance.updated", session.ID, map[string]any{
			"studentId": studentID,
			"status":    status,
		})
	}
	return out, err
}
