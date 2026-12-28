package postgres

import (
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	"testing"
)

// A dedicated subject test slot accepts a scoped specialized mock, not a practice.
func TestSubjectMockTestsSlotCompatibility(t *testing.T) {
	if !placementModeCompatible(assessment.PlacementTests, assessment.KindMock, "", "specialized", "subject") {
		t.Fatal("published subject mock cannot be placed into its own material's tests slot")
	}
	for _, tc := range []struct {
		slot              assessment.PlacementSlot
		category, subject string
	}{{assessment.PlacementTests, "qudrat", "subject"}, {assessment.PlacementTests, "specialized", ""}, {assessment.PlacementTraining, "specialized", "subject"}, {assessment.PlacementFoundation, "specialized", "subject"}} {
		if placementModeCompatible(tc.slot, assessment.KindMock, "", tc.category, tc.subject) {
			t.Fatalf("incompatible mock scope accepted: %+v", tc)
		}
	}
	if !placementModeCompatible(assessment.PlacementTests, assessment.KindNormal, assessment.ModeExam, "", "subject") || !placementModeCompatible(assessment.PlacementCourse, assessment.KindMock, "", "specialized", "subject") {
		t.Fatal("prior normal and course placements changed")
	}
}
