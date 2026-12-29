package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sort"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type SupportSchedulePreviewSlot struct {
	SlotID       string    `json:"slotId"`
	AssignmentID string    `json:"assignmentId"`
	Start        time.Time `json:"start"`
	End          time.Time `json:"end"`
	Capacity     int       `json:"capacity"`
}
type SupportSchedulePreviewInput struct {
	SchoolID        string                       `json:"schoolId"`
	ClassID         string                       `json:"classId"`
	PathID          string                       `json:"pathId"`
	SubjectID       string                       `json:"subjectId"`
	SkillID         string                       `json:"skillId"`
	WindowStart     time.Time                    `json:"windowStart"`
	WindowEnd       time.Time                    `json:"windowEnd"`
	InterventionIDs []string                     `json:"interventionIds"`
	Slots           []SupportSchedulePreviewSlot `json:"slots"`
}
type SupportSchedulePreviewSession struct {
	SlotID          string    `json:"slotId"`
	AssignmentID    string    `json:"assignmentId"`
	TeacherID       string    `json:"teacherId"`
	Start           time.Time `json:"start"`
	End             time.Time `json:"end"`
	InterventionIDs []string  `json:"interventionIds"`
}
type SupportSchedulePreviewDeferred struct {
	InterventionID string `json:"interventionId"`
	Reason         string `json:"reason"`
}
type SupportSchedulePreview struct {
	PreviewOnly        bool                             `json:"previewOnly"`
	AvailabilitySource string                           `json:"availabilitySource"`
	ConflictScope      string                           `json:"conflictScope"`
	Sessions           []SupportSchedulePreviewSession  `json:"sessions"`
	Deferred           []SupportSchedulePreviewDeferred `json:"deferred"`
}
type supportPreviewInterventions interface {
	ListSchedulePreviewInterventions(context.Context, string, string, string, string, string, []string) ([]learning.SchoolIntervention, error)
}
type supportPreviewOrganization interface {
	ResolveSchedulePreviewScope(context.Context, string, string, string, string, string, string, []string, []string, time.Time) (map[string]string, bool, error)
}
type ScheduleCommitmentReader interface {
	ListRemedialCommitments(context.Context, string, string, []string, []string, time.Time, time.Time, int) ([]realtime.RemedialCommitment, error)
}

func (s *InterventionService) WithScheduleCommitments(reader ScheduleCommitmentReader) *InterventionService {
	s.scheduleCommitments = reader
	return s
}

func normalizeSupportPreview(in SupportSchedulePreviewInput, now time.Time) (SupportSchedulePreviewInput, error) {
	canonical := func(s string) string { return strings.ToLower(strings.TrimSpace(s)) }
	for _, id := range []*string{&in.SchoolID, &in.ClassID, &in.PathID, &in.SubjectID, &in.SkillID} {
		*id = canonical(*id)
		if !coverageUUID.MatchString(*id) {
			return SupportSchedulePreviewInput{}, ErrInvalidInput
		}
	}
	if in.WindowStart.Before(now) || !scheduleInterval(in.WindowStart, in.WindowEnd) || in.WindowEnd.After(now.AddDate(0, 0, 30)) ||
		len(in.InterventionIDs) < 1 || len(in.InterventionIDs) > 50 || len(in.Slots) > 50 {
		return SupportSchedulePreviewInput{}, ErrInvalidInput
	}
	ids := map[string]bool{}
	in.InterventionIDs = append([]string(nil), in.InterventionIDs...)
	for i, id := range in.InterventionIDs {
		id = canonical(id)
		if !coverageUUID.MatchString(id) || ids[id] {
			return SupportSchedulePreviewInput{}, ErrInvalidInput
		}
		ids[id] = true
		in.InterventionIDs[i] = id
	}
	ids = map[string]bool{}
	in.Slots = append([]SupportSchedulePreviewSlot(nil), in.Slots...)
	for i, v := range in.Slots {
		v.SlotID = strings.TrimSpace(v.SlotID)
		v.AssignmentID = canonical(v.AssignmentID)
		if v.SlotID == "" || len(v.SlotID) > 80 || ids[v.SlotID] || !coverageUUID.MatchString(v.AssignmentID) ||
			v.Start.Before(in.WindowStart) || v.End.After(in.WindowEnd) || v.End.Sub(v.Start) < 15*time.Minute || v.End.Sub(v.Start) > 180*time.Minute || v.Capacity < 1 || v.Capacity > 50 {
			return SupportSchedulePreviewInput{}, ErrInvalidInput
		}
		ids[v.SlotID] = true
		in.Slots[i] = v
	}
	return in, nil
}

func uniqueSupportIDs(ids []string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	sort.Strings(out)
	return out
}

// PreviewSupportSchedule is provisional only: the manager's declared windows
// are not teacher-confirmed availability, and recorded remedial commitments
// are not a complete school calendar. Nothing is booked, sent, or published.
func (s *InterventionService) PreviewSupportSchedule(ctx context.Context, actor identity.User, in SupportSchedulePreviewInput) (SupportSchedulePreview, error) {
	if strings.TrimSpace(actor.ID) == "" || (!actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleSupervisor)) {
		return SupportSchedulePreview{}, ErrForbidden
	}
	in, err := normalizeSupportPreview(in, time.Now())
	if err != nil {
		return SupportSchedulePreview{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err = s.authorize(ctx, actor, in.SchoolID, in.ClassID, true); err != nil {
		return SupportSchedulePreview{}, err
	}
	repo, ok := s.repo.(supportPreviewInterventions)
	if !ok {
		return SupportSchedulePreview{}, ErrConflict
	}
	org, ok := s.org.(supportPreviewOrganization)
	if !ok || s.scheduleCommitments == nil {
		return SupportSchedulePreview{}, ErrConflict
	}
	rows, err := repo.ListSchedulePreviewInterventions(ctx, in.SchoolID, in.ClassID, in.PathID, in.SubjectID, in.SkillID, in.InterventionIDs)
	if err != nil {
		return SupportSchedulePreview{}, err
	}
	if len(rows) != len(in.InterventionIDs) {
		return SupportSchedulePreview{}, ErrForbidden
	}
	students := []string{}
	requestIDs := map[string]bool{}
	for _, id := range in.InterventionIDs {
		requestIDs[id] = true
	}
	snapshot := SchedulingSnapshot{SchoolID: in.SchoolID}
	for _, i := range rows {
		if !requestIDs[i.ID] || i.SchoolID != in.SchoolID || i.ClassID != in.ClassID || i.PathID != in.PathID || i.SubjectID != in.SubjectID || i.SkillID != in.SkillID || i.Status != learning.InterventionActive {
			return SupportSchedulePreview{}, ErrForbidden
		}
		delete(requestIDs, i.ID)
		students = append(students, i.StudentID)
		snapshot.Requests = append(snapshot.Requests, SchedulingRequest{Intervention: i, Earliest: in.WindowStart, Latest: in.WindowEnd})
	}
	students = uniqueSupportIDs(students)
	assignments := []string{}
	for _, v := range in.Slots {
		assignments = append(assignments, v.AssignmentID)
	}
	teachers, allowed, err := org.ResolveSchedulePreviewScope(ctx, actor.ID, in.SchoolID, in.ClassID, in.PathID, in.SubjectID, in.SkillID, uniqueSupportIDs(assignments), students, in.WindowEnd)
	if err != nil {
		return SupportSchedulePreview{}, err
	}
	if !allowed {
		return SupportSchedulePreview{}, ErrForbidden
	}
	teacherIDs := []string{}
	slots := map[string]SupportSlot{}
	for _, v := range in.Slots {
		teacher := teachers[v.AssignmentID]
		if teacher == "" {
			return SupportSchedulePreview{}, ErrForbidden
		}
		teacherIDs = append(teacherIDs, teacher)
		slot := SupportSlot{ID: v.SlotID, AssignmentID: v.AssignmentID, TeacherID: teacher, SchoolID: in.SchoolID, ClassID: in.ClassID, PathID: in.PathID, SubjectID: in.SubjectID, SkillID: in.SkillID, Start: v.Start, End: v.End, Capacity: v.Capacity, EligibleStudents: students}
		snapshot.Slots = append(snapshot.Slots, slot)
		slots[v.SlotID] = slot
	}
	fixed, err := s.scheduleCommitments.ListRemedialCommitments(ctx, in.SchoolID, in.ClassID, uniqueSupportIDs(teacherIDs), students, in.WindowStart, in.WindowEnd, maxCommitments+1)
	if err != nil {
		return SupportSchedulePreview{}, err
	}
	if len(fixed) > maxCommitments {
		return SupportSchedulePreview{}, ErrConflict
	}
	for _, v := range fixed {
		snapshot.Fixed = append(snapshot.Fixed, SupportCommitment{TeacherID: v.TeacherID, ClassID: v.ClassID, StudentIDs: uniqueSupportIDs(v.StudentIDs), Start: v.Start, End: v.End})
	}
	raw, err := json.Marshal(snapshot)
	if err != nil {
		return SupportSchedulePreview{}, err
	}
	sum := sha256.Sum256(raw)
	snapshot.Revision = hex.EncodeToString(sum[:])
	proposed, err := ProposeSupportSchedule(ctx, snapshot)
	if err != nil {
		return SupportSchedulePreview{}, err
	}
	out := SupportSchedulePreview{PreviewOnly: true, AvailabilitySource: "staff_supplied_unconfirmed", ConflictScope: "recorded_same_school_remedial_only", Sessions: []SupportSchedulePreviewSession{}, Deferred: []SupportSchedulePreviewDeferred{}}
	for _, p := range proposed.Sessions {
		v := slots[p.SlotID]
		out.Sessions = append(out.Sessions, SupportSchedulePreviewSession{SlotID: v.ID, AssignmentID: v.AssignmentID, TeacherID: v.TeacherID, Start: v.Start, End: v.End, InterventionIDs: p.InterventionIDs})
	}
	for _, d := range proposed.Deferred {
		out.Deferred = append(out.Deferred, SupportSchedulePreviewDeferred{InterventionID: d.InterventionID, Reason: d.Reason})
	}
	return out, nil
}
