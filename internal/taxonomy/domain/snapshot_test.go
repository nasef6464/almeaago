package domain

import (
	"strings"
	"testing"
)

func snapshotFixture() Bootstrap {
	return Bootstrap{
		Paths: []Path{
			{ID: "p1", Code: "QDR", Name: "القدرات", Status: StatusActive},
			{ID: "p-inactive", Code: "OLD", Name: "قديم", Status: StatusInactive},
		},
		Subjects: []Subject{
			{ID: "s1", PathID: "p1", LevelID: "l1", Code: "QNT", Name: "الكمي", Status: StatusActive},
		},
		Skills: []Skill{
			{ID: "k1", SubjectID: "s1", Code: "NUM", Name: "الأعداد", Description: "وصف", Kind: "main", Status: StatusActive},
			{ID: "k2", SubjectID: "s1", ParentSkillID: "k1", Code: "NUM-1", Name: "الجمع", Kind: "sub", Status: StatusActive},
			{ID: "k-off", SubjectID: "s1", Code: "OLD", Name: "مهارة قديمة", Kind: "main", Status: StatusArchived},
		},
	}
}

func TestTaxonomySnapshotIsDeterministicAndOrderInsensitive(t *testing.T) {
	fixture := snapshotFixture()
	first := TaxonomySnapshot(fixture)
	if !strings.HasPrefix(first, "tax-v1-") || len(first) != len("tax-v1-")+64 {
		t.Fatalf("unexpected snapshot format: %q", first)
	}
	reversed := snapshotFixture()
	reversed.Paths[0], reversed.Paths[1] = reversed.Paths[1], reversed.Paths[0]
	reversed.Skills[0], reversed.Skills[2] = reversed.Skills[2], reversed.Skills[0]
	if got := TaxonomySnapshot(reversed); got != first {
		t.Fatalf("snapshot must not depend on order: %q != %q", got, first)
	}
	if got := TaxonomySnapshot(snapshotFixture()); got != first {
		t.Fatalf("snapshot must be deterministic: %q != %q", got, first)
	}
}

func TestTaxonomySnapshotTracksOnlyActiveContractFields(t *testing.T) {
	base := TaxonomySnapshot(snapshotFixture())

	inactive := snapshotFixture()
	inactive.Skills[2].Description = "تغيير في مهارة غير نشطة"
	inactive.Paths[1].Name = "اسم جديد لمسار غير نشط"
	if got := TaxonomySnapshot(inactive); got != base {
		t.Fatalf("inactive changes must not invalidate active snapshot")
	}

	edited := snapshotFixture()
	edited.Skills[1].Description = "وصف مختلف"
	if got := TaxonomySnapshot(edited); got == base {
		t.Fatalf("active description edit must change snapshot")
	}

	reparented := snapshotFixture()
	reparented.Skills[1].ParentSkillID = ""
	if got := TaxonomySnapshot(reparented); got == base {
		t.Fatalf("active ancestry change must change snapshot")
	}

	retired := snapshotFixture()
	retired.Subjects[0].Status = StatusInactive
	if got := TaxonomySnapshot(retired); got == base {
		t.Fatalf("deactivating a subject must change snapshot")
	}

	if got := TaxonomySnapshot(Bootstrap{}); got == "" || !strings.HasPrefix(got, "tax-v1-") {
		t.Fatalf("empty taxonomy should still have a stable snapshot: %q", got)
	}
}
