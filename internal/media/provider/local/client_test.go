package local

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

func TestQuarantineRoundTripAndPrivateIsolation(t *testing.T) {
	client := New(Config{Dir: t.TempDir(), BaseURL: "http://localhost:8080", Secret: "test-secret-16chars"})
	finalKey := "questions/v2/DEMO/abc.png"
	quarantineKey := media.QuarantineKeyFor(finalKey)
	target, err := client.PresignQuarantinePut(quarantineKey, "image/png", "abc", 5, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	handler := client.Handler()
	req := httptest.NewRequest(http.MethodPut, strings.TrimPrefix(target.URL, "http://localhost:8080"), strings.NewReader("hello"))
	req.ContentLength = 5
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("quarantine PUT = %d %s", rec.Code, rec.Body.String())
	}
	// Tampered signature and public quarantine access are refused.
	bad := httptest.NewRequest(http.MethodPut, strings.TrimPrefix(target.URL, "http://localhost:8080")+"x", strings.NewReader("hello"))
	bad.ContentLength = 5
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, bad)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("tampered PUT = %d", rec.Code)
	}
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/dev-media/public/"+quarantineKey, nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("public quarantine GET = %d", rec.Code)
	}
	// Stage verified bytes, promote, then public final GET works.
	reader, info, err := client.OpenQuarantineObject(context.Background(), quarantineKey)
	if err != nil || info.SizeBytes != 5 {
		t.Fatalf("open quarantine: %+v %v", info, err)
	}
	stagedKey := media.StagedKeyFor(finalKey, "token123")
	writer, err := client.BeginStagedObject(context.Background(), stagedKey, "image/png", "abc", 5)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := io.Copy(writer, reader); err != nil {
		t.Fatal(err)
	}
	_ = reader.Close()
	if err := writer.Commit(); err != nil {
		t.Fatal(err)
	}
	if err := client.PromoteStagedObject(context.Background(), stagedKey, finalKey, "image/png", "abc"); err != nil {
		t.Fatal(err)
	}
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/dev-media/public/"+finalKey, nil))
	if rec.Code != http.StatusOK || rec.Body.String() != "hello" {
		t.Fatalf("public final GET = %d %q", rec.Code, rec.Body.String())
	}
	if _, err := client.PresignPut(finalKey, "image/png", "abc", time.Minute); err == nil {
		t.Fatal("final-key presign must stay disabled")
	}
	if client.PublicURL(quarantineKey) != "" {
		t.Fatal("quarantine must never get a public URL")
	}
}
