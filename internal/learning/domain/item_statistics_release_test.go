package domain

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestCTTReleaseSuppressesCellsAndFingerprintsOnlyReleasedAggregate(t *testing.T) {
	scope := cttScope()
	scope.PolicyVersion = CTTDiagnosticPolicy
	scope.MinComplete = CTTReleaseMinimumComplete
	scope.DataRevision = "internal-source-hash"
	form := []CTTFormItem{{"q1", 1, []int{0, 1, 2}, 1}}
	rows := [][]CTTAnswer{}
	for i := 0; i < 10; i++ {
		rows = append(rows, []CTTAnswer{cttAnswer(1, true)})
	}
	for i := 0; i < 19; i++ {
		rows = append(rows, []CTTAnswer{cttAnswer(0, false)})
	}
	rows = append(rows, []CTTAnswer{cttAnswer(2, false)})
	raw, err := ComputeCTT(scope, form, rows, 0)
	if err != nil {
		t.Fatal(err)
	}
	out, err := ReleaseCTTDiagnostic(raw)
	if err != nil || out.Status != "available" || out.Items[0].OptionCounts != nil || out.Items[0].Correct == nil || *out.Items[0].Correct != 10 || out.DataRevision == "" {
		t.Fatalf("small option cell: %+v %v", out, err)
	}
	rows[28] = []CTTAnswer{cttAnswer(2, false)}
	scope.DataRevision = "changed-source-hash"
	raw, err = ComputeCTT(scope, form, rows, 0)
	if err != nil {
		t.Fatal(err)
	}
	next, err := ReleaseCTTDiagnostic(raw)
	if err != nil || next.DataRevision != out.DataRevision {
		t.Fatal("hidden option change leaked in fingerprint")
	}
	buf, _ := json.Marshal(next)
	if strings.Contains(string(buf), "changed-source-hash") || strings.Contains(string(buf), "internal-source-hash") {
		t.Fatal("raw private fingerprint leaked")
	}
	raw, err = ComputeCTT(scope, form, rows[:9], 0)
	if err != nil {
		t.Fatal(err)
	}
	out, err = ReleaseCTTDiagnostic(raw)
	if err != nil || out.IncludedLearners != nil || out.DataRevision != "" || len(out.Items) != 0 {
		t.Fatalf("small cohort leaked: %+v %v", out, err)
	}
}
