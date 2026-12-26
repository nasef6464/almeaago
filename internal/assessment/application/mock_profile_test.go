package application

import (
	"encoding/json"
	"fmt"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	"testing"
)

func TestFullQudratMockShape(t *testing.T) {
	fixture := func() assessment.Assessment {
		strict, total, per := true, 7500, 1500
		a := assessment.Assessment{Version: assessment.Version{Kind: assessment.KindMock, MockCategory: "qudrat", MockPresentationMode: "qiyas_strict", MockStrictSectionLock: &strict, TimeLimitSeconds: &total, Presentation: json.RawMessage(`{"mockStructureProfile":"qudrat_full_120"}`)}}
		for i := 0; i < 5; i++ {
			sid := fmt.Sprintf("sec-%d", i)
			a.Sections = append(a.Sections, assessment.Section{ID: sid, TimeLimitSeconds: &per, StrictLock: true})
			for j := 0; j < 24; j++ {
				a.Questions = append(a.Questions, assessment.QuestionPlacement{QuestionID: fmt.Sprintf("q-%d-%d", i, j), SectionID: sid})
			}
		}
		return a
	}
	for _, tc := range []struct {
		name    string
		change  func(*assessment.Assessment)
		wantErr bool
	}{
		{"exact structural simulation", func(*assessment.Assessment) {}, false},
		{"missing question", func(a *assessment.Assessment) { a.Questions = a.Questions[:119] }, true},
		{"unequal block count", func(a *assessment.Assessment) { a.Questions[0].SectionID = a.Sections[1].ID }, true},
		{"missing block", func(a *assessment.Assessment) { a.Sections = a.Sections[:4] }, true},
		{"wrong total timer", func(a *assessment.Assessment) { v := 6000; a.Version.TimeLimitSeconds = &v }, true},
		{"wrong block timer", func(a *assessment.Assessment) { v := 1200; a.Sections[0].TimeLimitSeconds = &v }, true},
		{"untimed block", func(a *assessment.Assessment) { a.Sections[0].TimeLimitSeconds = nil }, true},
		{"flex block", func(a *assessment.Assessment) { a.Sections[0].StrictLock = false }, true},
		{"flex presentation", func(a *assessment.Assessment) { a.Version.MockPresentationMode = "flexible" }, true},
		{"disabled strict", func(a *assessment.Assessment) { v := false; a.Version.MockStrictSectionLock = &v }, true},
		{"wrong assessment kind", func(a *assessment.Assessment) { a.Version.Kind = assessment.KindNormal }, true},
		{"wrong category", func(a *assessment.Assessment) { a.Version.MockCategory = "tahsili" }, true},
		{"unknown profile", func(a *assessment.Assessment) {
			a.Version.Presentation = json.RawMessage(`{"mockStructureProfile":"not_a_profile"}`)
		}, true},
		{"existing short custom mock", func(a *assessment.Assessment) {
			a.Version.Presentation = nil
			a.Sections = a.Sections[:1]
			a.Questions = a.Questions[:1]
		}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := fixture()
			tc.change(&a)
			if got := validatePublishableShape(a); (got != nil) != tc.wantErr {
				t.Fatalf("shape error = %v wantErr = %v", got, tc.wantErr)
			}
		})
	}
}
func TestFullQudratProfileLegacyPresentation(t *testing.T) {
	for _, raw := range []string{`null`, `[]`, `"legacy"`, `{"custom":"true"}`} {
		full, err := readFullQudratProfile(json.RawMessage(raw))
		if err != nil || full {
			t.Fatalf("legacy %s: %v %v", raw, full, err)
		}
	}
}
func TestFullQudratProfileEscapedJSONKey(t *testing.T) {
	full, err := readFullQudratProfile(json.RawMessage(`{"mockStructureProfil\u0065":"qudrat_full_120"}`))
	if err != nil || !full {
		t.Fatalf("escaped key: %v %v", full, err)
	}
}
