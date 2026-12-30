package formula

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"os/exec"
	"path/filepath"
	"time"
)

// Adapter owns a single process slot. Construct once per service; never per request.
// Its executable is a deployment artifact, not an HTTP parameter.
type Adapter struct {
	path    string
	args    []string
	timeout time.Duration
	slot    chan struct{}
}

func NewAdapter(path string, timeout time.Duration) (*Adapter, error) {
	if !filepath.IsAbs(path) || timeout <= 0 || timeout > 5*time.Second {
		return nil, ErrInvalid
	}
	return &Adapter{path: path, timeout: timeout, slot: make(chan struct{}, 1)}, nil
}

type limitedOutput struct{ buf bytes.Buffer }

func (w *limitedOutput) Write(p []byte) (int, error) {
	if len(p) > MaxOutput-w.buf.Len() {
		return 0, ErrUnavailable
	}
	return w.buf.Write(p)
}
func (a *Adapter) Check(ctx context.Context, q Question, revision int64) (Response, error) {
	var zero Response
	digest, e := Digest()
	if e != nil {
		return zero, e
	}
	req := Request{Protocol, digest, revision, q}
	if !validRequest(req) {
		return zero, ErrInvalid
	}
	data, e := json.Marshal(req)
	if e != nil || len(data) > MaxInput {
		return zero, ErrInvalid
	}
	if ctx.Err() != nil {
		return zero, ErrDeadline
	}
	select {
	case a.slot <- struct{}{}:
		defer func() { <-a.slot }()
	default:
		return zero, ErrBusy
	}
	ctx, cancel := context.WithTimeout(ctx, a.timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, a.path, a.args...) // #nosec G204 -- Absolute deployment-configured executable; request JSON is passed only through bounded stdin. Private args are set only by tests.
	cmd.Env = []string{"GOMAXPROCS=1", "GOMEMLIMIT=32MiB", "GOTRACEBACK=none"}
	cmd.Stdin = bytes.NewReader(data)
	cmd.Stderr = io.Discard
	var output limitedOutput
	cmd.Stdout = &output
	cmd.WaitDelay = 100 * time.Millisecond
	err := cmd.Run()
	if ctx.Err() != nil {
		return zero, ErrDeadline
	}
	if err != nil {
		return zero, ErrUnavailable
	}
	var result Response
	if strictJSON(output.buf.Bytes(), MaxOutput, &result) != nil || result.Protocol != Protocol || result.SourceDigest != digest || result.Revision != revision || !validWarnings(result.Warnings) || !responseShape(output.buf.Bytes()) {
		return zero, ErrUnavailable
	}
	return result, nil
}
