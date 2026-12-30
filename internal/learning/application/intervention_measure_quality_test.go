package application

import (
	"context"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func TestInterventionMeasureRequiresBothEvidenceWindows(t *testing.T) {
	for _, tc := range []struct {
		name              string
		baseline, outcome int
		measured          bool
	}{
		{"limited baseline", 1, 4, false},
		{"limited outcome", 4, 1, false},
		{"both meet threshold", 4, 4, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			now := time.Now().UTC()
			baseline, post, threshold := 25.0, 75.0, 65.0
			bc, oc := 1, 3
			if tc.baseline == 1 {
				baseline = 0
				bc = 0
			}
			if tc.outcome == 1 {
				post = 0
				oc = 0
			}
			repo := &interventionRepoStub{current: learning.SchoolIntervention{ID: "i", SchoolID: "s", ClassID: "c", StudentID: "student", MinimumEvidence: 3, RemediationThreshold: &threshold, CreatedAt: now.Add(-time.Hour), UpdatedAt: now, Baseline: learning.InterventionEvidence{EvidenceCount: tc.baseline, Correct: bc, Accuracy: &baseline}}, outcome: learning.InterventionEvidence{EvidenceCount: tc.outcome, Correct: oc, Accuracy: &post}}
			svc := NewInterventionService(repo, interventionOrgStub{manage: true, student: true}, nil, nil)
			out, err := svc.Measure(context.Background(), interventionActor(identity.RoleSchoolAdmin), "i", now)
			if err != nil {
				t.Fatal(err)
			}
			if tc.measured {
				if out.Confidence != "measured" || out.Delta == nil || *out.Delta != 50 || out.ThresholdMet == nil || !*out.ThresholdMet {
					t.Fatalf("unexpected descriptive outcome %+v", out)
				}
			} else if out.Confidence != "insufficient" || out.Delta != nil || out.ThresholdMet != nil {
				t.Fatalf("must not infer change with insufficient evidence %+v", out)
			}
		})
	}
}
