package postgres

import (
	"strings"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// Regression: the search condition references the same bind parameter twice
// (title and code). Building it through add() passed a single index to a
// format string with two %d verbs, producing broken SQL (%!d(MISSING)) and
// a 500 on search-by-code.
func TestListWhereSearchReusesSingleBindParameter(t *testing.T) {
	parts, args := listWhere(assessment.ListQuery{Search: "QDR-101"})
	joined := strings.Join(parts, " AND ")
	want := "(v.title ILIKE '%'||$1||'%' OR a.assessment_code ILIKE '%'||$1||'%')"
	if !strings.Contains(joined, want) {
		t.Fatalf("search condition = %q, want it to contain %q", joined, want)
	}
	if strings.Contains(joined, "MISSING") {
		t.Fatalf("search condition contains Sprintf artifact: %q", joined)
	}
	if len(args) != 1 || args[0] != "QDR-101" {
		t.Fatalf("args = %#v, want exactly the search term", args)
	}
}

func TestListWhereSearchIndexFollowsEarlierFilters(t *testing.T) {
	parts, args := listWhere(assessment.ListQuery{
		PathID: "00000000-0000-4000-8000-000000000001",
		Search: "رياضيات",
	})
	joined := strings.Join(parts, " AND ")
	want := "(v.title ILIKE '%'||$2||'%' OR a.assessment_code ILIKE '%'||$2||'%')"
	if !strings.Contains(joined, want) {
		t.Fatalf("search condition = %q, want it to contain %q", joined, want)
	}
	if len(args) != 2 {
		t.Fatalf("args = %#v, want path id and search term", args)
	}
}
