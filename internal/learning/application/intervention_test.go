package application

import (
	"context"
	"errors"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

type interventionRepoStub struct {
	created  learning.SchoolIntervention
	current  learning.SchoolIntervention
	page     learning.InterventionPage
	baseline learning.InterventionEvidence
	outcome  learning.InterventionEvidence
}

func (r *interventionRepoStub) InterventionEvidenceSnapshot(_ context.Context, _ string, _ string, _ string, _ string, since *time.Time) (learning.InterventionEvidence, error) {
	if since == nil {
		return r.baseline, nil
	}
	return r.outcome, nil
}
func (r *interventionRepoStub) CreateSchoolIntervention(context.Context, string, learning.InterventionCreate, learning.StudyPlanWrite, []learning.StudyPlanItemSeed, learning.InterventionEvidence) (learning.SchoolIntervention, error) {
	return r.created, nil
}
func (r *interventionRepoStub) ListSchoolInterventions(context.Context, string, string, learning.InterventionStatus, int, int) (learning.InterventionPage, error) {
	return r.page, nil
}
func (r *interventionRepoStub) GetSchoolIntervention(context.Context, string) (learning.SchoolIntervention, error) {
	return r.current, nil
}
func (r *interventionRepoStub) PatchSchoolIntervention(context.Context, string, string, learning.InterventionPatch) (learning.SchoolIntervention, error) {
	return r.current, nil
}
func (r *interventionRepoStub) MeasureSchoolIntervention(context.Context, string, string, time.Time, learning.InterventionEvidence) (learning.SchoolIntervention, error) {
	x := r.current
	x.Outcome = &r.outcome
	return x, nil
}
func (r *interventionRepoStub) ListStudentInterventions(context.Context, string, learning.InterventionStatus, int, int) (learning.InterventionPage, error) {
	return r.page, nil
}

func (r *interventionRepoStub) MeasureApprovedSchoolIntervention(context.Context, identity.User, string, time.Time) (learning.SchoolIntervention, error) {
	x := r.current
	x.Baseline = r.baseline
	x.Outcome = &r.outcome
	return x, nil
}

func (r *interventionRepoStub) CloseApprovedSchoolIntervention(context.Context, identity.User, string, time.Time) (learning.SchoolIntervention, error) {
	closed := r.current
	closed.Status = learning.InterventionCompleted
	return closed, nil
}

func (r *interventionRepoStub) SaveSchoolInterventionDraft(context.Context, string, learning.InterventionCreate) (learning.SchoolIntervention, error) {
	return learning.SchoolIntervention{Status: learning.InterventionDraft}, nil
}
func (r *interventionRepoStub) UpdateSchoolInterventionDraft(context.Context, string, string, learning.InterventionDraftSettings) (learning.SchoolIntervention, error) {
	panic("unexpected draft update")
}
func (r *interventionRepoStub) DiscardSchoolInterventionDraft(context.Context, string, string, time.Time) error {
	panic("unexpected draft discard")
}
func (r *interventionRepoStub) ActivateSchoolInterventionDraft(context.Context, string, string, time.Time, learning.StudyPlanWrite, []learning.StudyPlanItemSeed) (learning.SchoolIntervention, error) {
	return learning.SchoolIntervention{Status: learning.InterventionActive}, nil
}

type interventionOrgStub struct{ manage, view, student bool }

func (o interventionOrgStub) CanManageLearningIntervention(context.Context, string, string, string) (bool, error) {
	return o.manage, nil
}
func (o interventionOrgStub) CanViewLearningInterventions(context.Context, string, string, string) (bool, error) {
	return o.view, nil
}
func (o interventionOrgStub) ValidateLearningInterventionStudent(context.Context, string, string, string) (bool, error) {
	return o.student, nil
}

type interventionTaxonomyStub struct{ ok bool }

func (t interventionTaxonomyStub) ValidateLearningInterventionSkill(context.Context, string, string, string) (bool, error) {
	return t.ok, nil
}

func interventionActor(role identity.Role) identity.User {
	return identity.User{ID: "actor-1", Roles: []identity.Role{role}}
}

func TestInterventionSupervisorListRequiresExactClass(t *testing.T) {
	s := NewInterventionService(&interventionRepoStub{}, interventionOrgStub{view: true}, interventionTaxonomyStub{ok: true}, nil)
	_, err := s.List(context.Background(), interventionActor(identity.RoleSupervisor), "school-1", "", learning.InterventionActive, 1, 20)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("want exact class requirement, got %v", err)
	}
}

func TestInterventionCreateRejectsStudentOutsideClassBeforePlan(t *testing.T) {
	s := NewInterventionService(&interventionRepoStub{}, interventionOrgStub{manage: true, student: false}, interventionTaxonomyStub{ok: true}, nil)
	_, err := s.Create(context.Background(), interventionActor(identity.RoleSchoolAdmin), learning.InterventionCreate{
		SchoolID: "school-1", ClassID: "class-1", StudentID: "student-1", PathID: "path-1", SubjectID: "subject-1", SkillID: "skill-1",
	})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("want forbidden, got %v", err)
	}
}

func TestInterventionMeasureNeedsMinimumEvidenceForMeasuredConfidence(t *testing.T) {
	accBase := 40.0
	accOutcome := 70.0
	now := time.Now().UTC()
	repo := &interventionRepoStub{
		current: learning.SchoolIntervention{ID: "i-1", SchoolID: "school-1", ClassID: "class-1", StudentID: "student-1", PathID: "path-1", SubjectID: "subject-1", SkillID: "skill-1", MinimumEvidence: 3, Baseline: learning.InterventionEvidence{EvidenceCount: 5, Correct: 2, Accuracy: &accBase}, CreatedAt: now.Add(-48 * time.Hour), UpdatedAt: now},
		outcome: learning.InterventionEvidence{EvidenceCount: 3, Correct: 2, Accuracy: &accOutcome},
	}
	s := NewInterventionService(repo, interventionOrgStub{manage: true}, interventionTaxonomyStub{ok: true}, nil)
	out, err := s.Measure(context.Background(), interventionActor(identity.RoleSchoolAdmin), "i-1", now)
	if err != nil {
		t.Fatal(err)
	}
	if out.Confidence != "measured" || out.Delta == nil || *out.Delta != 30 {
		t.Fatalf("unexpected outcome: %#v", out)
	}
}

func TestApprovedSchoolInterventionRequiresEvidenceOnBothSides(t *testing.T) {
	now := time.Now().UTC()
	low, high := 25.0, 75.0
	repo := &interventionRepoStub{
		current: learning.SchoolIntervention{ID: "approved", ActivatedAt: &now, UpdatedAt: now,
			Status: learning.InterventionActive, MinimumEvidence: 3, RemediationThreshold: &high},
		baseline: learning.InterventionEvidence{EvidenceCount: 2, Accuracy: &low},
		outcome:  learning.InterventionEvidence{EvidenceCount: 4, Accuracy: &high},
	}
	svc := NewInterventionService(repo, interventionOrgStub{manage: true, student: true}, nil, nil)
	result, err := svc.Measure(context.Background(), interventionActor(identity.RoleSupervisor), "approved", now)
	if err != nil || result.Confidence != "insufficient" || result.Delta != nil || result.ThresholdMet != nil {
		t.Fatalf("small baseline must not produce a comparison: %+v, %v", result, err)
	}
	repo.baseline.EvidenceCount = 4
	result, err = svc.Measure(context.Background(), interventionActor(identity.RoleSupervisor), "approved", now)
	if err != nil || result.Confidence != "measured" || result.Delta == nil || *result.Delta != 50 ||
		result.ThresholdMet == nil || !*result.ThresholdMet {
		t.Fatalf("sufficient school assessment evidence: %+v, %v", result, err)
	}
}

func TestApprovedSchoolInterventionCannotCloseThroughGenericPatch(t *testing.T) {
	now := time.Now().UTC()
	repo := &interventionRepoStub{current: learning.SchoolIntervention{
		ID: "approved", Status: learning.InterventionActive, ActivatedAt: &now, UpdatedAt: now, MinimumEvidence: 3,
	}}
	svc := NewInterventionService(repo, interventionOrgStub{manage: true}, nil, nil)
	_, err := svc.Patch(context.Background(), interventionActor(identity.RoleSupervisor), "approved", learning.InterventionPatch{
		ExpectedUpdatedAt: now, Status: learning.InterventionCompleted, MinimumEvidence: 1,
	})
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("generic patch bypassed approval: %v", err)
	}
}

func TestApprovedInterventionCloseUsesSavedMeasurementAndRevision(t *testing.T) {
	now := time.Now().UTC()
	const id = "00000000-0000-4000-8000-000000000001"
	beforeAccuracy, afterAccuracy := 75.0, 50.0
	repo := &interventionRepoStub{current: learning.SchoolIntervention{
		ID: id, Status: learning.InterventionActive, ActivatedAt: &now, UpdatedAt: now, MinimumEvidence: 4,
		Baseline: learning.InterventionEvidence{EvidenceCount: 3, Accuracy: &beforeAccuracy},
		Outcome:  &learning.InterventionEvidence{EvidenceCount: 4, Accuracy: &afterAccuracy, MeasuredAt: &now},
	}}
	svc := NewInterventionService(repo, interventionOrgStub{manage: true}, nil, nil)
	actor := interventionActor(identity.RoleSupervisor)
	if _, err := svc.CloseApproved(context.Background(), actor, id, now); !errors.Is(err, ErrConflict) {
		t.Fatalf("insufficient baseline was accepted: %v", err)
	}
	repo.current.Baseline.EvidenceCount = 4
	foreign := NewInterventionService(repo, interventionOrgStub{}, nil, nil)
	if _, err := foreign.CloseApproved(context.Background(), actor, id, now); !errors.Is(err, ErrNotFound) {
		t.Fatalf("out-of-scope closure exposed the intervention: %v", err)
	}
	if _, err := svc.CloseApproved(context.Background(), actor, id, now.Add(-time.Second)); !errors.Is(err, ErrConflict) {
		t.Fatalf("outdated revision was accepted: %v", err)
	}
	closed, err := svc.CloseApproved(context.Background(), actor, id, now)
	if err != nil || closed.Status != learning.InterventionCompleted || closed.Outcome == nil {
		t.Fatalf("authorized descriptive comparison was not closed: %+v, %v", closed, err)
	}
}

func TestInterventionPreviewUsesExistingScopeAndNeverWrites(t *testing.T) {
	input := learning.InterventionCreate{
		SchoolID: "00000000-0000-4000-8000-000000000001", ClassID: "00000000-0000-4000-8000-000000000002",
		StudentID: "00000000-0000-4000-8000-000000000003", PathID: "00000000-0000-4000-8000-000000000004",
		SubjectID: "00000000-0000-4000-8000-000000000005", SkillID: "00000000-0000-4000-8000-000000000006",
	}
	// No plan/evidence repository or assessment reader is provided. Accessing
	// one would fail this test even if it did not leave a persistent row.
	plan := NewStudyPlanService(nil, studyPlanTaxonomyStub{ok: true}, studyPlanContentStub{ok: true}, nil)
	for _, tc := range []struct {
		name string
		role identity.Role
		org  interventionOrgStub
		tax  bool
		want error
	}{
		{name: "scoped director", role: identity.RoleSchoolAdmin, org: interventionOrgStub{manage: true, student: true}, tax: true},
		{name: "scoped supervisor", role: identity.RoleSupervisor, org: interventionOrgStub{manage: true, student: true}, tax: true},
		{name: "platform admin", role: identity.RoleAdmin, org: interventionOrgStub{student: true}, tax: true},
		{name: "view only", role: identity.RoleSchoolAdmin, org: interventionOrgStub{view: true, student: true}, tax: true, want: ErrForbidden},
		{name: "foreign student", role: identity.RoleSupervisor, org: interventionOrgStub{manage: true}, tax: true, want: ErrForbidden},
		{name: "taxonomy mismatch", role: identity.RoleSchoolAdmin, org: interventionOrgStub{manage: true, student: true}, want: ErrInvalidInput},
		{name: "teacher", role: identity.RoleTeacher, org: interventionOrgStub{manage: true, student: true}, tax: true, want: ErrForbidden},
		{name: "student", role: identity.RoleStudent, org: interventionOrgStub{manage: true, student: true}, tax: true, want: ErrForbidden},
		{name: "parent", role: identity.RoleParent, org: interventionOrgStub{manage: true, student: true}, tax: true, want: ErrForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := NewInterventionService(nil, tc.org, interventionTaxonomyStub{ok: tc.tax}, plan)
			out, err := s.Preview(context.Background(), interventionActor(tc.role), input)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err=%v, want %v", err, tc.want)
			}
			if tc.want != nil {
				return
			}
			start, startErr := time.Parse(time.DateOnly, out.StartDate)
			end, endErr := time.Parse(time.DateOnly, out.EndDate)
			if startErr != nil || endErr != nil || !start.AddDate(0, 0, 13).Equal(end) ||
				out.DailyMinutes != 30 || out.PreferredStartTime != "17:00" || out.MinimumEvidence != 3 {
				t.Fatalf("preview does not match existing plan defaults: %+v", out)
			}
		})
	}
	malformed := input
	malformed.SkillID = "not-a-uuid"
	s := NewInterventionService(nil, nil, nil, nil)
	if _, err := s.Preview(context.Background(), interventionActor(identity.RoleAdmin), malformed); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("malformed identifier must be rejected before repository: %v", err)
	}
}
