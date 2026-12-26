package r2

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

func TestPrivateDraftStorageSignalsWriteOnceAndSignsActualPayload(t *testing.T) {
	const payload = "test bytes for the storage transport"
	var object string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/private/"+media.DraftFigurePrefix) || r.URL.RawQuery != "" || r.Header.Get("Authorization") == "" {
			t.Error("draft request used a public bucket or a URL capability")
			w.WriteHeader(http.StatusForbidden)
			return
		}
		switch r.Method {
		case http.MethodPut:
			data, _ := io.ReadAll(r.Body)
			if r.Header.Get("If-None-Match") != "*" || r.Header.Get("Cache-Control") != "private, no-store" || r.Header.Get("X-Amz-Content-Sha256") != sha256Hex(string(data)) || !strings.Contains(r.Header.Get("Authorization"), "SignedHeaders=cache-control;content-type;host;if-none-match;x-amz-content-sha256;x-amz-date") {
				t.Error("missing signed immutable condition or actual payload digest")
			}
			if object != "" {
				w.WriteHeader(http.StatusPreconditionFailed)
				return
			}
			object = string(data)
		case http.MethodGet:
			w.Header().Set("Content-Type", "image/webp")
			_, _ = io.WriteString(w, object)
		}
	}))
	defer srv.Close()
	c := New(Config{AccountID: "fixture", Bucket: "public", PrivateBucket: "private", PublicBaseURL: "https://public.example", Endpoint: srv.URL, AccessKeyID: "fixture", SecretAccessKey: "fixture", HTTPClient: srv.Client(), Clock: fixedClock})
	ctx := context.Background()
	key := media.DraftFigurePrefix + "fixture.webp"
	if err := c.PutDraftFigureOnce(ctx, key, []byte(payload)); err != nil {
		t.Fatal(err)
	}
	if err := c.PutDraftFigureOnce(ctx, key, []byte("different fixture bytes")); !errors.Is(err, media.ErrConflict) {
		t.Fatalf("unconditional overwrite: %v", err)
	}
	if data, err := c.ReadDraftFigure(ctx, key, int64(len(payload))); err != nil || string(data) != payload {
		t.Fatalf("original object did not survive immutable retry: %v", err)
	}
	if _, err := c.ReadDraftFigure(ctx, key, int64(len(payload)-1)); !errors.Is(err, media.ErrConflict) {
		t.Fatalf("unexpected read of oversize object: %v", err)
	}
}
