package communicationhttp

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

type deadlineRecorder struct {
	http.ResponseWriter
	deadline time.Time
	calls    int
}

func (w *deadlineRecorder) SetWriteDeadline(deadline time.Time) error {
	w.deadline = deadline
	w.calls++
	return nil
}

// The SSE stream must outlive the server's 30s WriteTimeout: the handler
// extends the write deadline in a bounded 90s window, renewed per keepalive.
func TestExtendStreamDeadlineSetsBoundedWindow(t *testing.T) {
	recorder := &deadlineRecorder{ResponseWriter: httptest.NewRecorder()}
	before := time.Now()
	extendStreamDeadline(recorder)
	if recorder.calls != 1 {
		t.Fatalf("SetWriteDeadline calls = %d, want 1", recorder.calls)
	}
	if recorder.deadline.Before(before.Add(85*time.Second)) || recorder.deadline.After(before.Add(95*time.Second)) {
		t.Fatalf("deadline = %v, want ~90s after %v", recorder.deadline, before)
	}
}

// Writers without deadline support (plain recorder) must not panic.
func TestExtendStreamDeadlineToleratesUnsupportedWriter(t *testing.T) {
	extendStreamDeadline(httptest.NewRecorder())
}
