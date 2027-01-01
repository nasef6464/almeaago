package formula

import "context"

const (
	probeNotChecked uint32 = iota
	probeChecking
	probeVerified
	probeDegraded
)

// StartStartupProbe uses one synthetic question and the same bounded process
// slot, deadline and protocol as the approval path. It does not change
// learner health or poll the worker. Production main invokes it once.
func (v *ApprovalValidator) StartStartupProbe(parent context.Context) {
	if parent == nil || v.adapter == nil {
		return
	}
	v.startupProbe.Do(func() {
		v.startupState.Store(probeChecking)
		go func() {
			ctx, cancel := context.WithTimeout(parent, v.adapter.timeout)
			defer cancel()
			response, err := v.adapter.Check(ctx, Question{PathCode: "QDR", LearnerPresentation: &Presentation{MathDirection: "rtl"}, Text: `$\frac{١}{٢}$`, Options: []string{`$\almeaaLTR{\frac{1}{2}}$`}}, 1)
			if err != nil || len(response.Warnings) != 0 {
				v.startupState.Store(probeDegraded)
				return
			}
			v.startupState.Store(probeVerified)
		}()
	})
}

// StartupProbeStatus describes startup only, not continuous availability.
func (v *ApprovalValidator) StartupProbeStatus() string {
	if v.adapter == nil {
		return "disabled"
	}
	switch v.startupState.Load() {
	case probeChecking:
		return "checking"
	case probeVerified:
		return "startup_verified"
	case probeDegraded:
		return "startup_degraded"
	default:
		return "not_checked"
	}
}
