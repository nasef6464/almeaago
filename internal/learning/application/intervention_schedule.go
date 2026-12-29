package application

import (
	"context"
	"errors"
	"sort"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// SchedulingSnapshot is internal, server-resolved input, never an untrusted DTO.
// Slots are explicit availability windows with an active teaching assignment;
// EligibleStudents are the authoritative authorized class roster for that slot.
// A future caller must independently authorize every intervention and slot,
// resolve current contracts, and revalidate before any approved write.
type SchedulingSnapshot struct {
	SchoolID string
	Revision string
	Requests []SchedulingRequest
	Slots    []SupportSlot
	Fixed    []SupportCommitment
}
type SchedulingRequest struct {
	Intervention     learning.SchoolIntervention
	Earliest, Latest time.Time
}
type SupportSlot struct {
	ID, SchoolID, ClassID, PathID, SubjectID, SkillID, TeacherID, AssignmentID string
	Start, End                                                                 time.Time
	Capacity                                                                   int
	EligibleStudents                                                           []string
}
type SupportCommitment struct {
	TeacherID, ClassID string
	StudentIDs         []string
	Start, End         time.Time
}
type SupportSessionProposal struct {
	SlotID          string
	InterventionIDs []string
}
type DeferredIntervention struct {
	InterventionID, Reason string
}
type SupportScheduleProposal struct {
	SchoolID, Revision string
	Sessions           []SupportSessionProposal
	Deferred           []DeferredIntervention
}

var ErrInvalidSchedulingSnapshot = errors.New("invalid or oversized scheduling snapshot")
var ErrInvalidScheduleProposal = errors.New("invalid support schedule proposal")

const (
	maxScheduleRequests = 250
	maxScheduleSlots    = 250
	maxCommitments      = 500
	maxSlotStudents     = 250
)

func scheduleInterval(start, end time.Time) bool {
	return !start.IsZero() && !end.IsZero() && start.Before(end)
}
func scheduleOverlap(a, b, c, d time.Time) bool { return a.Before(d) && c.Before(b) }
func scheduleContains(xs []string, x string) bool {
	for _, v := range xs {
		if v == x {
			return true
		}
	}
	return false
}
func validateSchedulingSnapshot(s SchedulingSnapshot) error {
	if s.SchoolID == "" || s.Revision == "" || len(s.Requests) > maxScheduleRequests || len(s.Slots) > maxScheduleSlots || len(s.Fixed) > maxCommitments {
		return ErrInvalidSchedulingSnapshot
	}
	ids := map[string]bool{}
	for _, r := range s.Requests {
		i := r.Intervention
		if i.ID == "" || ids[i.ID] || i.SchoolID != s.SchoolID || i.ClassID == "" || i.PathID == "" || i.SubjectID == "" || i.SkillID == "" || i.StudentID == "" || i.Status != learning.InterventionActive || !scheduleInterval(r.Earliest, r.Latest) {
			return ErrInvalidSchedulingSnapshot
		}
		ids[i.ID] = true
	}
	ids = map[string]bool{}
	for _, v := range s.Slots {
		if v.ID == "" || ids[v.ID] || v.SchoolID != s.SchoolID || v.ClassID == "" || v.PathID == "" || v.SubjectID == "" || v.SkillID == "" || v.TeacherID == "" || v.AssignmentID == "" || !scheduleInterval(v.Start, v.End) || v.Capacity < 1 || v.Capacity > maxSlotStudents || len(v.EligibleStudents) > maxSlotStudents {
			return ErrInvalidSchedulingSnapshot
		}
		ids[v.ID] = true
	}
	for _, v := range s.Fixed {
		if !scheduleInterval(v.Start, v.End) || len(v.StudentIDs) > maxSlotStudents || (v.TeacherID == "" && v.ClassID == "" && len(v.StudentIDs) == 0) {
			return ErrInvalidSchedulingSnapshot
		}
	}
	return nil
}

func matchingScope(r SchedulingRequest, v SupportSlot) bool {
	i := r.Intervention
	return i.SchoolID == v.SchoolID && i.ClassID == v.ClassID && i.PathID == v.PathID && i.SubjectID == v.SubjectID && i.SkillID == v.SkillID && scheduleContains(v.EligibleStudents, i.StudentID)
}
func withinWindow(r SchedulingRequest, v SupportSlot) bool {
	return !v.Start.Before(r.Earliest) && !v.End.After(r.Latest)
}
func commitmentConflict(v SupportSlot, student string, b SupportCommitment) bool {
	return scheduleOverlap(v.Start, v.End, b.Start, b.End) && (v.TeacherID == b.TeacherID || v.ClassID == b.ClassID || scheduleContains(b.StudentIDs, student))
}

// ProposeSupportSchedule is a deterministic earliest-deadline/earliest-slot
// heuristic, not an optimality claim. It only returns an unapplied draft.
func ProposeSupportSchedule(ctx context.Context, s SchedulingSnapshot) (SupportScheduleProposal, error) {
	if err := ctx.Err(); err != nil {
		return SupportScheduleProposal{}, err
	}
	if err := validateSchedulingSnapshot(s); err != nil {
		return SupportScheduleProposal{}, err
	}
	requests := append([]SchedulingRequest(nil), s.Requests...)
	slots := append([]SupportSlot(nil), s.Slots...)
	sort.Slice(requests, func(i, j int) bool {
		if requests[i].Latest.Equal(requests[j].Latest) {
			return requests[i].Intervention.ID < requests[j].Intervention.ID
		}
		return requests[i].Latest.Before(requests[j].Latest)
	})
	sort.Slice(slots, func(i, j int) bool {
		if slots[i].Start.Equal(slots[j].Start) {
			return slots[i].ID < slots[j].ID
		}
		return slots[i].Start.Before(slots[j].Start)
	})
	p := SupportScheduleProposal{SchoolID: s.SchoolID, Revision: s.Revision, Sessions: []SupportSessionProposal{}, Deferred: []DeferredIntervention{}}
	used := map[string]int{}
	bookings := map[string]SupportCommitment{}
	for _, r := range requests {
		matched, window, capacity, placed := false, false, false, false
		for _, v := range slots {
			if err := ctx.Err(); err != nil {
				return SupportScheduleProposal{}, err
			}
			if !matchingScope(r, v) {
				continue
			}
			matched = true
			if !withinWindow(r, v) {
				continue
			}
			window = true
			b := bookings[v.ID]
			if len(b.StudentIDs) >= v.Capacity || scheduleContains(b.StudentIDs, r.Intervention.StudentID) {
				continue
			}
			capacity = true
			conflict := false
			for _, f := range s.Fixed {
				if commitmentConflict(v, r.Intervention.StudentID, f) {
					conflict = true
					break
				}
			}
			if !conflict {
				for id, f := range bookings {
					if id != v.ID && commitmentConflict(v, r.Intervention.StudentID, f) {
						conflict = true
						break
					}
				}
			}
			if conflict {
				continue
			}
			idx, exists := used[v.ID]
			if !exists {
				idx = len(p.Sessions)
				used[v.ID] = idx
				p.Sessions = append(p.Sessions, SupportSessionProposal{SlotID: v.ID})
				b = SupportCommitment{TeacherID: v.TeacherID, ClassID: v.ClassID, Start: v.Start, End: v.End}
			}
			p.Sessions[idx].InterventionIDs = append(p.Sessions[idx].InterventionIDs, r.Intervention.ID)
			b.StudentIDs = append(b.StudentIDs, r.Intervention.StudentID)
			bookings[v.ID] = b
			placed = true
			break
		}
		if !placed {
			reason := "schedule_conflict"
			if !matched {
				reason = "no_eligible_assignment"
			} else if !window {
				reason = "no_available_window"
			} else if !capacity {
				reason = "capacity_or_duplicate_student"
			}
			p.Deferred = append(p.Deferred, DeferredIntervention{InterventionID: r.Intervention.ID, Reason: reason})
		}
	}
	if err := VerifySupportSchedule(ctx, s, p); err != nil {
		return SupportScheduleProposal{}, err
	}
	return p, nil
}

// VerifySupportSchedule checks the output independently from allocation order.
// It certifies feasibility and complete accounting, not global optimality or
// continued authorization after the snapshot revision changes.
func VerifySupportSchedule(ctx context.Context, s SchedulingSnapshot, p SupportScheduleProposal) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := validateSchedulingSnapshot(s); err != nil {
		return err
	}
	if p.SchoolID != s.SchoolID || p.Revision != s.Revision || len(p.Sessions) > len(s.Slots) || len(p.Deferred) > len(s.Requests) {
		return ErrInvalidScheduleProposal
	}
	req := map[string]SchedulingRequest{}
	slots := map[string]SupportSlot{}
	used := map[string]bool{}
	seen := map[string]bool{}
	for _, r := range s.Requests {
		req[r.Intervention.ID] = r
	}
	for _, v := range s.Slots {
		slots[v.ID] = v
	}
	commitments := append([]SupportCommitment(nil), s.Fixed...)
	for _, session := range p.Sessions {
		if err := ctx.Err(); err != nil {
			return err
		}
		v, ok := slots[session.SlotID]
		if !ok || used[v.ID] || len(session.InterventionIDs) < 1 || len(session.InterventionIDs) > v.Capacity {
			return ErrInvalidScheduleProposal
		}
		used[v.ID] = true
		b := SupportCommitment{TeacherID: v.TeacherID, ClassID: v.ClassID, Start: v.Start, End: v.End}
		for _, id := range session.InterventionIDs {
			r, ok := req[id]
			if !ok || seen[id] || !matchingScope(r, v) || !withinWindow(r, v) || scheduleContains(b.StudentIDs, r.Intervention.StudentID) {
				return ErrInvalidScheduleProposal
			}
			for _, f := range commitments {
				if commitmentConflict(v, r.Intervention.StudentID, f) {
					return ErrInvalidScheduleProposal
				}
			}
			seen[id] = true
			b.StudentIDs = append(b.StudentIDs, r.Intervention.StudentID)
		}
		commitments = append(commitments, b)
	}
	for _, d := range p.Deferred {
		if _, ok := req[d.InterventionID]; !ok || seen[d.InterventionID] {
			return ErrInvalidScheduleProposal
		}
		switch d.Reason {
		case "no_eligible_assignment", "no_available_window", "capacity_or_duplicate_student", "schedule_conflict":
		default:
			return ErrInvalidScheduleProposal
		}
		seen[d.InterventionID] = true
	}
	if len(seen) != len(req) {
		return ErrInvalidScheduleProposal
	}
	return ctx.Err()
}
