package postgres

import "testing"

// audit_logs.status only allows success/blocked/failed (migration 000007).
// Rewards mutations historically wrote "succeeded", which made every audited
// rewards write fail against a real database while stubbed tests stayed green.
func TestNormalizeAuditStatus(t *testing.T) {
	cases := map[string]string{
		"":          "success",
		"succeeded": "success",
		"success":   "success",
		"blocked":   "blocked",
		"failed":    "failed",
	}
	for in, want := range cases {
		if got := normalizeAuditStatus(in); got != want {
			t.Fatalf("normalizeAuditStatus(%q) = %q, want %q", in, got, want)
		}
	}
}
