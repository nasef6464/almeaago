package r2

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

func quarantineClient(transport http.RoundTripper) *Client {
	return New(Config{
		AccountID:       "account123",
		Bucket:          "almeaa-public",
		PrivateBucket:   "almeaa-private",
		PublicBaseURL:   "https://cdn.example",
		AccessKeyID:     "k",
		SecretAccessKey: "s",
		Clock:           fixedClock,
		HTTPClient:      &http.Client{Transport: transport},
	})
}

func TestOpenQuarantineObjectStreamsFromPrivateBucket(t *testing.T) {
	hash := strings.Repeat("a", 64)
	finalKey := "questions/v2/Q-1/" + hash + ".png"
	payload := []byte("png-bytes")
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.Method != http.MethodGet {
			t.Fatalf("expected GET, got %s", req.Method)
		}
		if req.URL.Path != "/almeaa-private/quarantine/v1/"+finalKey {
			t.Fatalf("expected private quarantine path, got %q", req.URL.Path)
		}
		if !strings.HasPrefix(req.Header.Get("Authorization"), "AWS4-HMAC-SHA256 Credential=k/") {
			t.Fatalf("missing signed authorization: %q", req.Header.Get("Authorization"))
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Header: http.Header{
				"Content-Length":    {"9"},
				"Content-Type":      {"image/png"},
				"X-Amz-Meta-Sha256": {hash},
			},
			Body: io.NopCloser(strings.NewReader(string(payload))),
		}, nil
	})
	client := quarantineClient(transport)
	body, info, err := client.OpenQuarantineObject(context.Background(), media.QuarantineKeyFor(finalKey))
	if err != nil {
		t.Fatalf("open quarantine: %v", err)
	}
	defer body.Close()
	got, err := io.ReadAll(body)
	if err != nil || string(got) != string(payload) {
		t.Fatalf("streamed bytes mismatch: %q err=%v", got, err)
	}
	if !info.Exists || info.SizeBytes != 9 || info.MimeType != "image/png" || info.SHA256 != hash {
		t.Fatalf("unexpected info: %#v", info)
	}
	if _, _, err := client.OpenQuarantineObject(context.Background(), finalKey); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("opening a final key through quarantine must be refused, got %v", err)
	}
}

func TestOpenQuarantineObjectNotFound(t *testing.T) {
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: http.StatusNotFound, Header: http.Header{}, Body: http.NoBody}, nil
	})
	client := quarantineClient(transport)
	_, _, err := client.OpenQuarantineObject(context.Background(), media.QuarantineKeyFor("questions/v2/Q-1/x.png"))
	if !errors.Is(err, media.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestPromoteStagedObjectCopiesServerSideToFinalBucket(t *testing.T) {
	hash := strings.Repeat("b", 64)
	finalKey := "questions/v2/Q-1/" + hash + ".png"
	stagedKey := media.StagedKeyFor(finalKey, "0123456789abcdef0123456789abcdef")
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.Method != http.MethodPut {
			t.Fatalf("expected copy PUT, got %s", req.Method)
		}
		if req.URL.Path != "/almeaa-public/"+finalKey {
			t.Fatalf("expected final public bucket path, got %q", req.URL.Path)
		}
		if got := req.Header.Get("X-Amz-Copy-Source"); got != "/almeaa-private/"+stagedKey {
			t.Fatalf("unexpected copy source %q", got)
		}
		if req.Header.Get("X-Amz-Metadata-Directive") != "REPLACE" ||
			req.Header.Get("Content-Type") != "image/png" ||
			req.Header.Get("Cache-Control") != cacheControl ||
			req.Header.Get("X-Amz-Meta-Sha256") != hash {
			t.Fatalf("promotion must replace metadata with verified values: %#v", req.Header)
		}
		auth := req.Header.Get("Authorization")
		for _, signed := range []string{"x-amz-copy-source", "x-amz-metadata-directive", "x-amz-meta-sha256"} {
			if !strings.Contains(auth, signed) {
				t.Fatalf("signed headers must include %s: %q", signed, auth)
			}
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{},
			Body:       io.NopCloser(strings.NewReader(`<?xml version="1.0"?><CopyObjectResult><ETag>"abc"</ETag></CopyObjectResult>`)),
		}, nil
	})
	client := quarantineClient(transport)
	if err := client.PromoteStagedObject(context.Background(), stagedKey, finalKey, "image/png", hash); err != nil {
		t.Fatalf("promote: %v", err)
	}
	// Private final keys promote into the private bucket with no-store.
	privateKey := "courses/videos/v1/LES-1/" + hash + ".mp4"
	transport2 := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.URL.Path != "/almeaa-private/"+privateKey {
			t.Fatalf("expected private final path, got %q", req.URL.Path)
		}
		if req.Header.Get("Cache-Control") != privateCacheControl {
			t.Fatalf("private promotion must be no-store: %#v", req.Header)
		}
		return &http.Response{
			StatusCode: http.StatusOK, Header: http.Header{},
			Body: io.NopCloser(strings.NewReader(`<CopyObjectResult><ETag>"x"</ETag></CopyObjectResult>`)),
		}, nil
	})
	if err := quarantineClient(transport2).PromoteStagedObject(context.Background(), media.StagedKeyFor(privateKey, "0123456789abcdef0123456789abcdef"), privateKey, "video/mp4", hash); err != nil {
		t.Fatalf("private promote: %v", err)
	}
	if err := client.PromoteStagedObject(context.Background(), finalKey, finalKey, "image/png", hash); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("promoting from a final key must be refused, got %v", err)
	}
	// The client-writable quarantine key is never a promotion source: its
	// presigned PUT could swap bytes after verification (TOCTOU).
	if err := client.PromoteStagedObject(context.Background(), media.QuarantineKeyFor(finalKey), finalKey, "image/png", hash); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("promoting from quarantine must be refused, got %v", err)
	}
	if err := client.PromoteStagedObject(context.Background(), stagedKey, media.QuarantineKeyFor(finalKey), "image/png", hash); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("promoting into quarantine must be refused, got %v", err)
	}
	if err := client.PromoteStagedObject(context.Background(), stagedKey, stagedKey, "image/png", hash); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("promoting into a staged key must be refused, got %v", err)
	}
}

func TestPromoteStagedObjectRejectsErrorDocumentIn200(t *testing.T) {
	hash := strings.Repeat("c", 64)
	finalKey := "questions/v2/Q-1/" + hash + ".png"
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusOK, Header: http.Header{},
			Body: io.NopCloser(strings.NewReader(`<Error><Code>NoSuchKey</Code></Error>`)),
		}, nil
	})
	err := quarantineClient(transport).PromoteStagedObject(context.Background(), media.StagedKeyFor(finalKey, "0123456789abcdef0123456789abcdef"), finalKey, "image/png", hash)
	if !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("copy error document must not count as promotion, got %v", err)
	}
}

func TestDeleteQuarantineObjectAndPresignRefusals(t *testing.T) {
	hash := strings.Repeat("d", 64)
	finalKey := "questions/v2/Q-1/" + hash + ".png"
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.Method != http.MethodDelete || req.URL.Path != "/almeaa-private/quarantine/v1/"+finalKey {
			t.Fatalf("unexpected delete request %s %q", req.Method, req.URL.Path)
		}
		return &http.Response{StatusCode: http.StatusNoContent, Header: http.Header{}, Body: http.NoBody}, nil
	})
	client := quarantineClient(transport)
	if err := client.DeleteQuarantineObject(context.Background(), media.QuarantineKeyFor(finalKey)); err != nil {
		t.Fatalf("delete quarantine: %v", err)
	}
	if err := client.DeleteQuarantineObject(context.Background(), finalKey); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("deleting a final key through quarantine must be refused, got %v", err)
	}
	if _, err := client.PresignQuarantinePut(finalKey, "image/png", hash, 100, 10*time.Minute); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("quarantine presign for a final key must be refused, got %v", err)
	}
	if _, err := client.PresignQuarantinePut(media.QuarantineKeyFor(finalKey), "image/png", hash, 0, 10*time.Minute); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("quarantine presign without declared size must be refused, got %v", err)
	}
	if _, err := client.PresignGet(media.QuarantineKeyFor(finalKey), 5*time.Minute); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("quarantine objects must not get a portable GET capability, got %v", err)
	}
	if client.PublicURL(media.QuarantineKeyFor(finalKey)) != "" {
		t.Fatal("quarantine key must not expose a public URL")
	}
	stagedKey := media.StagedKeyFor(finalKey, "0123456789abcdef0123456789abcdef")
	if _, err := client.PresignQuarantinePut(stagedKey, "image/png", hash, 100, 10*time.Minute); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("no presign may ever be issued for a staged key, got %v", err)
	}
	if _, err := client.PresignGet(stagedKey, 5*time.Minute); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("staged objects must not get a portable GET capability, got %v", err)
	}
	if client.PublicURL(stagedKey) != "" {
		t.Fatal("staged key must not expose a public URL")
	}
	if err := client.DeleteStagedObject(context.Background(), media.QuarantineKeyFor(finalKey)); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("deleting quarantine through the staged path must be refused, got %v", err)
	}
	if err := client.DeleteQuarantineObject(context.Background(), stagedKey); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("deleting staged through the quarantine path must be refused, got %v", err)
	}
}

func TestBeginStagedObjectStreamsServerOnlyPutToPrivateBucket(t *testing.T) {
	payload := []byte("verified-png-bytes")
	hash := strings.Repeat("e", 64)
	finalKey := "questions/v2/Q-1/" + hash + ".png"
	stagedKey := media.StagedKeyFor(finalKey, "0123456789abcdef0123456789abcdef")
	var gotBody []byte
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.Method != http.MethodPut {
			t.Fatalf("expected PUT, got %s", req.Method)
		}
		if req.URL.Path != "/almeaa-private/"+stagedKey {
			t.Fatalf("staged PUT must target the private bucket staged key, got %q", req.URL.Path)
		}
		if req.ContentLength != int64(len(payload)) {
			t.Fatalf("staged PUT must bind declared content length, got %d", req.ContentLength)
		}
		if req.Header.Get("Content-Type") != "image/png" ||
			req.Header.Get("Cache-Control") != privateCacheControl ||
			req.Header.Get("If-None-Match") != "*" ||
			req.Header.Get("X-Amz-Content-Sha256") != hash ||
			req.Header.Get("X-Amz-Meta-Sha256") != hash {
			t.Fatalf("staged PUT headers must bind type/cache/write-once/digest: %#v", req.Header)
		}
		auth := req.Header.Get("Authorization")
		for _, signed := range []string{"cache-control", "content-length", "content-type", "if-none-match", "x-amz-content-sha256", "x-amz-meta-sha256"} {
			if !strings.Contains(auth, signed) {
				t.Fatalf("signed headers must include %s: %q", signed, auth)
			}
		}
		body, err := io.ReadAll(req.Body)
		if err != nil {
			return nil, err
		}
		gotBody = body
		return &http.Response{StatusCode: http.StatusOK, Header: http.Header{}, Body: http.NoBody}, nil
	})
	client := quarantineClient(transport)
	writer, err := client.BeginStagedObject(context.Background(), stagedKey, "image/png", hash, int64(len(payload)))
	if err != nil {
		t.Fatalf("begin staged: %v", err)
	}
	if _, err := writer.Write(payload[:8]); err != nil {
		t.Fatalf("staged write: %v", err)
	}
	if _, err := writer.Write(payload[8:]); err != nil {
		t.Fatalf("staged write: %v", err)
	}
	if err := writer.Commit(); err != nil {
		t.Fatalf("staged commit: %v", err)
	}
	if string(gotBody) != string(payload) {
		t.Fatalf("staged body mismatch: %q", gotBody)
	}
	// Only staged keys may be written this way.
	if _, err := client.BeginStagedObject(context.Background(), media.QuarantineKeyFor(finalKey), "image/png", hash, 10); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("staging into quarantine must be refused, got %v", err)
	}
	if _, err := client.BeginStagedObject(context.Background(), finalKey, "image/png", hash, 10); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("staging into a final key must be refused, got %v", err)
	}
}

func TestStagedObjectAbortAndShortCommitDoNotSucceed(t *testing.T) {
	hash := strings.Repeat("f", 64)
	stagedKey := media.StagedKeyFor("questions/v2/Q-1/"+hash+".png", "0123456789abcdef0123456789abcdef")
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		// Drain whatever arrives; an aborted/short body must not be
		// reported as a stored object by Commit.
		_, _ = io.Copy(io.Discard, req.Body)
		return &http.Response{StatusCode: http.StatusOK, Header: http.Header{}, Body: http.NoBody}, nil
	})
	client := quarantineClient(transport)

	writer, err := client.BeginStagedObject(context.Background(), stagedKey, "image/png", hash, 100)
	if err != nil {
		t.Fatalf("begin staged: %v", err)
	}
	if _, err := writer.Write([]byte("short")); err != nil {
		t.Fatalf("staged write: %v", err)
	}
	if err := writer.Commit(); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("short staged commit must fail, got %v", err)
	}

	writer2, err := client.BeginStagedObject(context.Background(), stagedKey, "image/png", hash, 100)
	if err != nil {
		t.Fatalf("begin staged: %v", err)
	}
	if err := writer2.Abort(); err != nil {
		t.Fatalf("staged abort: %v", err)
	}
	if err := writer2.Commit(); !errors.Is(err, media.ErrUnavailable) {
		t.Fatalf("commit after abort must fail, got %v", err)
	}
}
