package postgres

import (
	"errors"
	"testing"
	"time"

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
	plan := learning.StudyPlanWrite{
		Name: "Support", PathID: input.PathID, StartDate: "2026-12-03", EndDate: "2026-12-16",
		DailyMinutes: 30, PreferredStartTime: "17:00", Status: learning.StudyPlanActive,
	}
	if _, err := f.repo.ActivateSchoolInterventionDraft(f.ctx, evidenceOtherStudent, draft.ID,
		draft.UpdatedAt.Add(-time.Second), plan, nil, learning.InterventionEvidence{}); !errors.Is(err, learning.ErrConflict) {
		t.Fatalf("stale approval = %v, want conflict", err)
	}
	active, err := f.repo.ActivateSchoolInterventionDraft(f.ctx, evidenceOtherStudent, draft.ID,
		draft.UpdatedAt, plan, nil, learning.InterventionEvidence{})
	if err != nil || active.Status != learning.InterventionActive || active.StudyPlanID == "" || active.ActivatedAt == nil {
		t.Fatalf("active = %+v, error = %v", active, err)
	}
	if _, err := f.repo.ActivateSchoolInterventionDraft(f.ctx, evidenceOtherStudent, draft.ID,
		draft.UpdatedAt, plan, nil, learning.InterventionEvidence{}); !errors.Is(err, learning.ErrConflict) {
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
