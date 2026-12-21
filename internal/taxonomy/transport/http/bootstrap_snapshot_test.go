package taxonomyhttp

import (
	"testing"

	taxonomy "github.com/nasef6464/almeaago/internal/taxonomy/domain"
)

func TestPresentAdminBootstrapIncludesServerSnapshot(t *testing.T) {
	value := taxonomy.Bootstrap{
		Paths:    []taxonomy.Path{{ID: "p1", Code: "QDR", Name: "القدرات", Status: taxonomy.StatusActive}},
		Subjects: []taxonomy.Subject{{ID: "s1", PathID: "p1", Code: "QNT", Name: "الكمي", Status: taxonomy.StatusActive}},
		Skills:   []taxonomy.Skill{{ID: "k1", SubjectID: "s1", Code: "NUM", Name: "الأعداد", Kind: "main", Status: taxonomy.StatusActive}},
	}
	presented := presentAdminBootstrap(value)
	got, ok := presented["snapshot"].(string)
	if !ok || got == "" || got != taxonomy.TaxonomySnapshot(value) {
		t.Fatalf("admin bootstrap must include the server-issued snapshot, got %#v", presented["snapshot"])
	}
	if got == taxonomy.TaxonomySnapshot(taxonomy.Bootstrap{}) {
		t.Fatalf("snapshot must identify the active taxonomy")
	}
}
