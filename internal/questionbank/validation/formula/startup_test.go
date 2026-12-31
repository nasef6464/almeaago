package formula

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func awaitStartup(t *testing.T, v *ApprovalValidator, want string) {
	t.Helper()
	deadline := time.Now().Add(7 * time.Second)
	for time.Now().Before(deadline) {
		got := v.StartupProbeStatus()
		if got == want {
			return
		}
		if got != "checking" {
			t.Fatalf("probe got %q, want %q", got, want)
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("probe did not settle: %s", v.StartupProbeStatus())
}
func TestStartupProbeDisabledAndMissing(t *testing.T) {
	disabled, err := NewApprovalValidator("", time.Second)
	if err != nil {
		t.Fatal(err)
	}
	disabled.StartStartupProbe(context.Background())
	awaitStartup(t, disabled, "disabled")
	missing, err := NewApprovalValidator(filepath.Join(t.TempDir(), "missing"), time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if missing.StartupProbeStatus() != "not_checked" {
		t.Fatal("constructing validator must not start a process")
	}
	missing.StartStartupProbe(context.Background())
	awaitStartup(t, missing, "startup_degraded")
	missing.StartStartupProbe(context.Background())
	awaitStartup(t, missing, "startup_degraded")
}
func TestStartupProbeCompiledWorker(t *testing.T) {
	worker := os.Getenv("FORMULA_WORKER")
	if worker == "" {
		t.Skip("set FORMULA_WORKER to compiled local binary")
	}
	v, err := NewApprovalValidator(worker, 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	v.StartStartupProbe(context.Background())
	awaitStartup(t, v, "startup_verified")
	v.StartStartupProbe(context.Background())
	awaitStartup(t, v, "startup_verified")
}

func TestStartupProbeDeadlineAndCancellation(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	for _, cancelled := range []bool{false, true} {
		v, err := NewApprovalValidator(exe, 100*time.Millisecond)
		if err != nil {
			t.Fatal(err)
		}
		v.adapter.args = []string{"-test.run=^TestHelperProcess$", "--", "sleep"}
		ctx, cancel := context.WithCancel(context.Background())
		if cancelled {
			cancel()
		}
		start := time.Now()
		v.StartStartupProbe(ctx)
		awaitStartup(t, v, "startup_degraded")
		cancel()
		if time.Since(start) > time.Second || len(v.adapter.slot) != 0 {
			t.Fatal("probe exceeded deadline or held its slot")
		}
	}
}

func TestStartupProbeMissingParentDoesNotStart(t *testing.T) {
	v, err := NewApprovalValidator(filepath.Join(t.TempDir(), "missing"), time.Second)
	if err != nil {
		t.Fatal(err)
	}
	var parent context.Context
	v.StartStartupProbe(parent)
	awaitStartup(t, v, "not_checked")
}
