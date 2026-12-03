package postgres

import (
	"errors"
	"testing"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func TestSchoolInterventionDraftPostgres(t *testing.T) {
	f := newEvidenceFixture(t)
	for _, table := range []string{"school_interventions", "study_plans", "skills"} {
		if _, err := f.db.Exec(f.ctx, "CREATE TABLE "+table+" (LIKE public."+table+" INCLUDING ALL)"); err != nil {
			t.Fatal(err)
		}
	}
	input := learning.InterventionCreate{
		SchoolID: evidencePath, ClassID: evidenceSubject, StudentID: evidenceStudent,
		PathID: evidencePath, SubjectID: evidenceSubject, SkillID: evidenceSkill, MinimumEvidence: 3,
	}
	draft, err := f.repo.SaveSchoolInterventionDraft(f.ctx, evidenceOtherStudent, input)
	if err != nil || draft.Status != learning.InterventionDraft || draft.StudyPlanID != "" || draft.ActivatedAt != nil || draft.Baseline.MeasuredAt != nil {
		t.Fatalf("draft = %+v, error = %v", draft, err)
	}
	mine, err := f.repo.ListStudentInterventions(f.ctx, input.StudentID, learning.InterventionDraft, 1, 20)
	if err != nil || len(mine.Items) != 0 {
		t.Fatalf("learner draft leak: %+v, %v", mine, err)
	}
	threshold := 71.0
	edited, err := f.repo.UpdateSchoolInterventionDraft(f.ctx, evidenceOtherStudent, draft.ID, learning.InterventionDraftSettings{
		ExpectedUpdatedAt: draft.UpdatedAt, RemediationThreshold: &threshold, MinimumEvidence: 5,
	})
	if err != nil || edited.StudentID != draft.StudentID || edited.Status != learning.InterventionDraft ||
		edited.StudyPlanID != "" || edited.MinimumEvidence != 5 || edited.RemediationThreshold == nil ||
		*edited.RemediationThreshold != threshold || !edited.UpdatedAt.After(draft.UpdatedAt) {
		t.Fatalf("edited draft = %+v, error = %v", edited, err)
	}
	if err := f.repo.DiscardSchoolInterventionDraft(f.ctx, evidenceOtherStudent, draft.ID, draft.UpdatedAt); !errors.Is(err, learning.ErrConflict) {
		t.Fatalf("stale discard = %v, want conflict", err)
	}
	discarded, err := f.repo.SaveSchoolInterventionDraft(f.ctx, evidenceOtherStudent, input)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.repo.DiscardSchoolInterventionDraft(f.ctx, evidenceOtherStudent, discarded.ID, discarded.UpdatedAt); err != nil {
		t.Fatal(err)
	}
	if _, err := f.repo.GetSchoolIntervention(f.ctx, discarded.ID); !errors.Is(err, learning.ErrNotFound) {
		t.Fatalf("discarded draft returned %v, want not found", err)
	}
	plan := learning.StudyPlanWrite{
		Name: "Support", PathID: input.PathID, StartDate: "2026-12-03", EndDate: "2026-12-16",
		DailyMinutes: 30, PreferredStartTime: "17:00", Status: learning.StudyPlanActive,
	}
	if _, err := f.repo.ActivateSchoolInterventionDraft(f.ctx, evidenceOtherStudent, draft.ID,
		draft.UpdatedAt, plan, nil); !errors.Is(err, learning.ErrConflict) {
		t.Fatalf("stale approval = %v, want conflict", err)
	}
	active, err := f.repo.ActivateSchoolInterventionDraft(f.ctx, evidenceOtherStudent, draft.ID,
		edited.UpdatedAt, plan, nil)
	if err != nil || active.Status != learning.InterventionActive || active.StudyPlanID == "" || active.ActivatedAt == nil || active.Baseline.MeasuredAt != nil {
		t.Fatalf("active = %+v, error = %v", active, err)
	}
	if err := f.repo.DiscardSchoolInterventionDraft(f.ctx, evidenceOtherStudent, active.ID, active.UpdatedAt); !errors.Is(err, learning.ErrConflict) {
		t.Fatalf("discard active plan = %v, want conflict", err)
	}
	if _, err := f.repo.ActivateSchoolInterventionDraft(f.ctx, evidenceOtherStudent, draft.ID,
		draft.UpdatedAt, plan, nil); !errors.Is(err, learning.ErrConflict) {
		t.Fatalf("repeated approval = %v, want conflict", err)
	}
	mine, err = f.repo.ListStudentInterventions(f.ctx, input.StudentID, learning.InterventionActive, 1, 20)
	if err != nil || len(mine.Items) != 1 || mine.Items[0].StudyPlanID != active.StudyPlanID {
		t.Fatalf("learner active plan = %+v, error = %v", mine, err)
	}
	var plans int
	if err := f.db.QueryRow(f.ctx, "SELECT count(*) FROM study_plans").Scan(&plans); err != nil || plans != 1 {
		t.Fatalf("created plans = %d, error = %v", plans, err)
	}
}
