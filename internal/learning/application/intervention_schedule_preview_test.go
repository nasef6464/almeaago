package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
	"testing"
	"time"
)

const previewSchool = "70000000-0000-4000-8000-000000000001"
const previewClass = "70000000-0000-4000-8000-000000000002"
const previewPath = "70000000-0000-4000-8000-000000000003"
const previewSubject = "70000000-0000-4000-8000-000000000004"
const previewSkill = "70000000-0000-4000-8000-000000000005"
const previewIntervention = "70000000-0000-4000-8000-000000000006"
const previewAssignment = "70000000-0000-4000-8000-000000000007"
const previewStudent = "70000000-0000-4000-8000-000000000008"
const previewTeacher = "70000000-0000-4000-8000-000000000009"

type schedulePreviewRepo struct {
	interventionRepoStub
	items []learning.SchoolIntervention
}

func (r schedulePreviewRepo) ListSchedulePreviewInterventions(context.Context, string, string, string, string, string, []string) ([]learning.SchoolIntervention, error) {
	return r.items, nil
}

type schedulePreviewOrg struct {
	interventionOrgStub
	allowed bool
}

func (o schedulePreviewOrg) ResolveSchedulePreviewScope(context.Context, string, string, string, string, string, string, []string, []string, time.Time) (map[string]string, bool, error) {
	return map[string]string{previewAssignment: previewTeacher}, o.allowed, nil
}

type schedulePreviewCommitments struct{ items []realtime.RemedialCommitment }

func (r schedulePreviewCommitments) ListRemedialCommitments(context.Context, string, string, []string, []string, time.Time, time.Time, int) ([]realtime.RemedialCommitment, error) {
	return r.items, nil
}
func schedulePreviewInput() SupportSchedulePreviewInput {
	start := time.Now().UTC().Add(time.Hour).Truncate(time.Minute)
	return SupportSchedulePreviewInput{SchoolID: previewSchool, ClassID: previewClass, PathID: previewPath, SubjectID: previewSubject, SkillID: previewSkill, WindowStart: start, WindowEnd: start.Add(3 * time.Hour), InterventionIDs: []string{previewIntervention}, Slots: []SupportSchedulePreviewSlot{{SlotID: "first", AssignmentID: previewAssignment, Start: start, End: start.Add(30 * time.Minute), Capacity: 2}}}
}
func TestSupportSchedulePreviewAuthorizationAndConflict(t *testing.T) {
	input := schedulePreviewInput()
	item := learning.SchoolIntervention{ID: previewIntervention, SchoolID: previewSchool, ClassID: previewClass, PathID: previewPath, SubjectID: previewSubject, SkillID: previewSkill, StudentID: previewStudent, Status: learning.InterventionActive}
	repo := schedulePreviewRepo{items: []learning.SchoolIntervention{item}}
	org := schedulePreviewOrg{interventionOrgStub: interventionOrgStub{manage: true}, allowed: true}
	service := NewInterventionService(&repo, org, interventionTaxonomyStub{ok: true}, nil).WithScheduleCommitments(schedulePreviewCommitments{})
	actor := identity.User{ID: "70000000-0000-4000-8000-000000000010", Roles: []identity.Role{identity.RoleSupervisor}}
	got, err := service.PreviewSupportSchedule(context.Background(), actor, input)
	if err != nil || !got.PreviewOnly || len(got.Sessions) != 1 || got.Sessions[0].TeacherID != previewTeacher || got.AvailabilitySource != "staff_supplied_unconfirmed" {
		t.Fatalf("%+v %v", got, err)
	}
	service.WithScheduleCommitments(schedulePreviewCommitments{items: []realtime.RemedialCommitment{{TeacherID: previewTeacher, ClassID: previewClass, Start: input.Slots[0].Start, End: input.Slots[0].End}}})
	got, err = service.PreviewSupportSchedule(context.Background(), actor, input)
	if err != nil || len(got.Sessions) != 0 || len(got.Deferred) != 1 || got.Deferred[0].Reason != "schedule_conflict" {
		t.Fatalf("%+v %v", got, err)
	}
	if _, err = service.PreviewSupportSchedule(context.Background(), identity.User{ID: actor.ID, Roles: []identity.Role{identity.RoleTeacher}}, input); !errors.Is(err, ErrForbidden) {
		t.Fatalf("%v", err)
	}
	service.org = schedulePreviewOrg{interventionOrgStub: interventionOrgStub{manage: true}, allowed: false}
	if _, err = service.PreviewSupportSchedule(context.Background(), actor, input); !errors.Is(err, ErrForbidden) {
		t.Fatalf("%v", err)
	}
}
