package assessmenthttp

import (
	"net/url"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	"testing"
)

// The optional version pin: absent keeps the current published/current
// behaviour, a positive integer pins that exact version, and anything
// else is invalid input rather than a silent fallback.
func TestParsePrintVersion(t *testing.T) {
	version, err := parsePrintVersion(url.Values{})
	if err != nil || version != nil {
		t.Fatalf("absent version = %v err=%v, want nil, nil", version, err)
	}
	version, err = parsePrintVersion(url.Values{"version": {"3"}})
	if err != nil || version == nil || *version != 3 {
		t.Fatalf("version=3 = %v err=%v, want 3", version, err)
	}
	for _, raw := range []string{"", "0", "-1", "abc", "1.5", " 2", "2 "} {
		if version, err := parsePrintVersion(url.Values{"version": {raw}}); err == nil || version != nil {
			t.Fatalf("version=%q = %v err=%v, want invalid", raw, version, err)
		}
	}
}

// Distribution is the default print mode; preview must be explicit.
func TestParsePrintMode(t *testing.T) {
	mode, err := parsePrintMode(url.Values{})
	if err != nil || mode != assessment.PrintDistribution {
		t.Fatalf("absent mode = %q err=%v, want distribution", mode, err)
	}
	for raw, want := range map[string]assessment.PrintMode{
		"distribution": assessment.PrintDistribution,
		"preview":      assessment.PrintPreview,
	} {
		mode, err := parsePrintMode(url.Values{"mode": {raw}})
		if err != nil || mode != want {
			t.Fatalf("mode=%q = %q err=%v, want %q", raw, mode, err, want)
		}
	}
	for _, raw := range []string{"", "draft", "PREVIEW", " preview"} {
		if mode, err := parsePrintMode(url.Values{"mode": {raw}}); err == nil || mode != "" {
			t.Fatalf("mode=%q = %q err=%v, want invalid", raw, mode, err)
		}
	}
}
