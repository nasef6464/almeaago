package r2

import (
	"context"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func fixedClock() time.Time {
	return time.Date(2026, 9, 25, 10, 0, 0, 0, time.UTC)
}

func TestPresignQuarantinePutProducesScopedPrivateR2URL(t *testing.T) {
	hash := strings.Repeat("a", 64)
	client := New(Config{
		AccountID:       "account123",
		Bucket:          "almeaa-media",
		PrivateBucket:   "almeaa-private",
		PublicBaseURL:   "https://cdn.example",
		AccessKeyID:     "k",
		SecretAccessKey: "s",
		Clock:           fixedClock,
	})

	finalKey := "questions/v2/Q-1/" + hash + ".webp"
	if _, err := client.PresignPut(finalKey, "image/webp", hash, 15*time.Minute); err != media.ErrUnavailable {
		t.Fatalf("final-key presign must be disabled, got %v", err)
	}
	target, err := client.PresignQuarantinePut(media.QuarantineKeyFor(finalKey), "image/webp", hash, 12345, 15*time.Minute)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	parsed, err := url.Parse(target.URL)
	if err != nil {
		t.Fatalf("parse presigned URL: %v", err)
	}
	if parsed.Host != "account123.r2.cloudflarestorage.com" {
		t.Fatalf("unexpected host %q", parsed.Host)
	}
	if parsed.Path != "/almeaa-private/quarantine/v1/questions/v2/Q-1/"+hash+".webp" {
		t.Fatalf("unexpected path %q", parsed.Path)
	}
	query := parsed.Query()
	if query.Get("X-Amz-Algorithm") != algorithm || query.Get("X-Amz-Signature") == "" ||
		query.Get("X-Amz-SignedHeaders") != "cache-control;content-length;content-type;host;x-amz-meta-sha256" {
		t.Fatalf("missing signature query: %s", parsed.RawQuery)
	}
	// Fixed synthetic SigV4 vector computed independently from the AWS canonical-request specification.
	if got := query.Get("X-Amz-Signature"); got != "9db70314890d961cc3511d441932538b47b24ad816d2201ae58b86236822e9b8" {
		t.Fatalf("PUT canonical signature mismatch: %s", got)
	}
	if query.Get("X-Amz-Expires") != "900" {
		t.Fatalf("unexpected expiry %q", query.Get("X-Amz-Expires"))
	}
	if !strings.Contains(query.Get("X-Amz-Credential"), "/20260925/auto/s3/aws4_request") {
		t.Fatalf("unexpected credential scope %q", query.Get("X-Amz-Credential"))
	}
	if target.Method != http.MethodPut || target.Headers["Content-Type"] != "image/webp" ||
		target.Headers["Content-Length"] != "12345" ||
		target.Headers["x-amz-meta-sha256"] != hash ||
		target.Headers["Cache-Control"] != privateCacheControl {
		t.Fatalf("unexpected signed headers: %#v", target.Headers)
	}
	if !target.ExpiresAt.Equal(fixedClock().Add(15 * time.Minute)) {
		t.Fatalf("unexpected expiresAt %v", target.ExpiresAt)
	}
}

func TestHeadVerifiesStoredObjectMetadata(t *testing.T) {
	hash := strings.Repeat("b", 64)
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.Method != http.MethodHead {
			t.Fatalf("expected HEAD, got %s", req.Method)
		}
		if req.Header.Get("X-Amz-Content-Sha256") != emptyPayloadSHA || req.Header.Get("X-Amz-Date") != "20260925T100000Z" {
			t.Fatalf("missing signed request headers: %#v", req.Header)
		}
		const want = "AWS4-HMAC-SHA256 Credential=k/20260925/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=0ce815965228b87d8e06748ce58af3a7e2d35656ae9170f60b4510b20321243e"
		if req.Header.Get("Authorization") != want {
			t.Fatal("HEAD canonical signature mismatch")
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Header: http.Header{
				"Content-Length":    []string{"3456"},
				"Content-Type":      []string{"image/webp"},
				"X-Amz-Meta-Sha256": []string{hash},
			},
			Body: http.NoBody,
		}, nil
	})
	client := New(Config{
		AccountID:       "account123",
		Bucket:          "almeaa-media",
		PrivateBucket:   "almeaa-private",
		PublicBaseURL:   "https://cdn.example",
		AccessKeyID:     "k",
		SecretAccessKey: "s",
		Clock:           fixedClock,
		HTTPClient:      &http.Client{Transport: transport},
	})

	info, err := client.Head(context.Background(), "questions/v2/Q-1/"+hash+".webp")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !info.Exists || info.SizeBytes != 3456 || info.MimeType != "image/webp" || info.SHA256 != hash {
		t.Fatalf("unexpected object info: %#v", info)
	}
}

func TestPublicURLUsesEscapedImmutableKey(t *testing.T) {
	client := New(Config{PublicBaseURL: "https://cdn.example/"})
	got := client.PublicURL("questions/v2/Q 1/a.webp")
	if got != "https://cdn.example/questions/v2/Q%201/a.webp" {
		t.Fatalf("unexpected public URL %q", got)
	}
	if docURL := client.PublicURL("library/documents/DOC-1/a.pdf"); docURL != "" {
		t.Fatalf("expected empty public URL for private library document, got %q", docURL)
	}
}

func TestPrivateDocumentUsesPrivateBucketAndNoStoreCacheControl(t *testing.T) {
	hash := strings.Repeat("c", 64)
	client := New(Config{
		AccountID:       "account123",
		Bucket:          "almeaa-public",
		PrivateBucket:   "almeaa-private-docs",
		PublicBaseURL:   "https://cdn.example",
		AccessKeyID:     "k",
		SecretAccessKey: "s",
		Clock:           fixedClock,
	})
	if _, err := client.PresignPut("library/documents/DOC-1/"+hash+".pdf", "application/pdf", hash, 10*time.Minute); err != media.ErrUnavailable {
		t.Fatalf("final-key presign must be disabled, got %v", err)
	}
	target, err := client.PresignQuarantinePut(media.QuarantineKeyFor("library/documents/DOC-1/"+hash+".pdf"), "application/pdf", hash, 2048, 10*time.Minute)
	if err != nil {
		t.Fatalf("presign quarantine put: %v", err)
	}
	if !strings.Contains(target.URL, "/almeaa-private-docs/quarantine/v1/library/documents/") {
		t.Fatalf("expected private bucket route, got %q", target.URL)
	}
	if target.Headers["Cache-Control"] != "private, no-store" {
		t.Fatalf("expected private, no-store cache-control, got %q", target.Headers["Cache-Control"])
	}
	getURL, err := client.PresignGet("library/documents/DOC-1/"+hash+".pdf", 5*time.Minute)
	if err != nil {
		t.Fatalf("presign get: %v", err)
	}
	if !strings.Contains(getURL, "/almeaa-private-docs/library/documents/") || !strings.Contains(getURL, "X-Amz-Signature=") {
		t.Fatalf("expected signed private bucket get URL, got %q", getURL)
	}
	parsedGet, err := url.Parse(getURL)
	if err != nil {
		t.Fatalf("parse GET URL: %v", err)
	}
	if got := parsedGet.Query().Get("X-Amz-Signature"); got != "f64f9ed33017766afe2b6466ca3353f5e407d79349c869e72e3b728b25dd6841" {
		t.Fatalf("GET canonical signature mismatch: %s", got)
	}
	srcTarget, err := client.PresignQuarantinePut(media.QuarantineKeyFor("question-sources/v2/SRC-1/"+hash+".png"), "image/png", hash, 4096, 10*time.Minute)
	if err != nil {
		t.Fatalf("presign source page quarantine put: %v", err)
	}
	if !strings.Contains(srcTarget.URL, "/almeaa-private-docs/quarantine/v1/question-sources/") || srcTarget.Headers["Cache-Control"] != "private, no-store" {
		t.Fatalf("expected private bucket and no-store for question source page, got %#v", srcTarget)
	}
	if client.PublicURL("question-sources/v2/SRC-1/"+hash+".png") != "" {
		t.Fatalf("expected empty public URL for question source page")
	}
}

func TestDraftFigureUsesPrivateR2Bucket(t *testing.T) {
	hash := strings.Repeat("c", 64)
	client := New(Config{AccountID: "account123", Bucket: "fixture-public", PrivateBucket: "fixture-private", PublicBaseURL: "https://cd.example", AccessKeyID: "fixture", SecretAccessKey: "fixture", Clock: fixedClock})
	key := media.DraftFigurePrefix + hash + ".webp"
	if target, err := client.PresignPut(key, "image/webp", hash, time.Minute); err != media.ErrUnavailable || target.URL != "" {
		t.Fatalf("draft figures cannot get a client PUT capability: %v", err)
	}
	if client.PublicURL(key) != "" {
		t.Fatal("private draft key exposed a public CDN URL")
	}
	if target, err := client.PresignGet(key, time.Minute); err != media.ErrUnavailable || target != "" {
		t.Fatalf("draft figures cannot get a portable GET capability: %v", err)
	}
}

func TestPrivateObjectsFailClosedWhenPrivateBucketMissingOrEqual(t *testing.T) {
	hash := strings.Repeat("d", 64)
	for _, tc := range []struct {
		name          string
		privateBucket string
	}{
		{name: "blank", privateBucket: ""},
		{name: "equal", privateBucket: "almeaa-public"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := New(Config{
				AccountID:       "account123",
				Bucket:          "almeaa-public",
				PrivateBucket:   tc.privateBucket,
				PublicBaseURL:   "https://cdn.example",
				AccessKeyID:     "k",
				SecretAccessKey: "s",
				Clock:           fixedClock,
			})
			// Without a distinct private quarantine bucket the provider is
			// unavailable as a whole: no upload capability of any kind.
			if client.Available() {
				t.Fatal("provider without distinct private bucket must be unavailable")
			}
			if _, err := client.PresignQuarantinePut(media.QuarantineKeyFor("questions/v2/Q-1/"+hash+".webp"), "image/webp", hash, 100, 10*time.Minute); err != media.ErrUnavailable {
				t.Fatalf("expected quarantine presign to fail closed, got %v", err)
			}
			// Private keys fail closed
			for _, privKey := range []string{
				"library/documents/DOC-1/" + hash + ".pdf",
				"question-sources/v2/SRC-1/" + hash + ".png",
				media.DraftFigurePrefix + hash + ".webp",
				"courses/documents/v1/CRS-1/" + hash + ".pdf",
				"courses/videos/v1/LES-1/" + hash + ".mp4",
			} {
				if _, err := client.PresignPut(privKey, "application/pdf", hash, 10*time.Minute); err != media.ErrUnavailable {
					t.Fatalf("expected ErrUnavailable for PresignPut(%s), got %v", privKey, err)
				}
				if _, err := client.PresignQuarantinePut(media.QuarantineKeyFor(privKey), "application/pdf", hash, 100, 10*time.Minute); err != media.ErrUnavailable {
					t.Fatalf("expected ErrUnavailable for PresignQuarantinePut(%s), got %v", privKey, err)
				}
				if _, err := client.PresignGet(privKey, 5*time.Minute); err != media.ErrUnavailable {
					t.Fatalf("expected ErrUnavailable for PresignGet(%s), got %v", privKey, err)
				}
				if _, err := client.Head(context.Background(), privKey); err != media.ErrUnavailable {
					t.Fatalf("expected ErrUnavailable for Head(%s), got %v", privKey, err)
				}
			}
		})
	}
}

func TestCourseMediaRoutingPublicThumbnailAndPrivateDocsVideos(t *testing.T) {
	hash := strings.Repeat("e", 64)
	var seenHeadPaths []string
	transport := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		seenHeadPaths = append(seenHeadPaths, req.URL.Path)
		return &http.Response{
			StatusCode: http.StatusOK,
			Header: http.Header{
				"Content-Length":    []string{"1024"},
				"Content-Type":      []string{"application/pdf"},
				"X-Amz-Meta-Sha256": []string{hash},
			},
			Body: http.NoBody,
		}, nil
	})
	client := New(Config{
		AccountID:       "account123",
		Bucket:          "almeaa-public",
		PrivateBucket:   "almeaa-private",
		PublicBaseURL:   "https://cdn.example",
		AccessKeyID:     "k",
		SecretAccessKey: "s",
		HTTPClient:      &http.Client{Transport: transport},
		Clock:           fixedClock,
	})

	thumbKey := "courses/thumbnails/v1/CRS-1/" + hash + ".webp"
	if _, err := client.PresignPut(thumbKey, "image/webp", hash, 10*time.Minute); err != media.ErrUnavailable {
		t.Fatalf("thumbnail final-key presign must be disabled, got %v", err)
	}
	thumbTarget, err := client.PresignQuarantinePut(media.QuarantineKeyFor(thumbKey), "image/webp", hash, 512, 10*time.Minute)
	if err != nil {
		t.Fatalf("thumbnail quarantine presign put: %v", err)
	}
	if !strings.Contains(thumbTarget.URL, "/almeaa-private/quarantine/v1/courses/thumbnails/") || thumbTarget.Headers["Cache-Control"] != privateCacheControl {
		t.Fatalf("expected private quarantine bucket for thumbnail upload, got %#v", thumbTarget)
	}
	if got := client.PublicURL(thumbKey); got != "https://cdn.example/"+thumbKey {
		t.Fatalf("expected public URL for thumbnail, got %q", got)
	}

	for _, tc := range []struct {
		key  string
		mime string
	}{
		{key: "courses/documents/v1/CRS-1/" + hash + ".pdf", mime: "application/pdf"},
		{key: "courses/videos/v1/LES-1/" + hash + ".mp4", mime: "video/mp4"},
	} {
		putTarget, err := client.PresignQuarantinePut(media.QuarantineKeyFor(tc.key), tc.mime, hash, 1024, 10*time.Minute)
		if err != nil {
			t.Fatalf("private quarantine presign put (%s): %v", tc.key, err)
		}
		if !strings.Contains(putTarget.URL, "/almeaa-private/quarantine/v1/"+tc.key) || putTarget.Headers["Cache-Control"] != privateCacheControl {
			t.Fatalf("expected private quarantine bucket & no-store for %s, got %#v", tc.key, putTarget)
		}
		if got := client.PublicURL(tc.key); got != "" {
			t.Fatalf("expected empty public URL for %s, got %q", tc.key, got)
		}
		getURL, err := client.PresignGet(tc.key, 5*time.Minute)
		if err != nil {
			t.Fatalf("private presign get (%s): %v", tc.key, err)
		}
		if !strings.Contains(getURL, "/almeaa-private/"+tc.key) || !strings.Contains(getURL, "X-Amz-Signature=") {
			t.Fatalf("expected signed private get URL for %s, got %q", tc.key, getURL)
		}
		if _, err := client.Head(context.Background(), tc.key); err != nil {
			t.Fatalf("private head (%s): %v", tc.key, err)
		}
	}
	for _, p := range seenHeadPaths {
		if !strings.HasPrefix(p, "/almeaa-private/courses/") {
			t.Fatalf("expected HEAD to target private bucket, got %q", p)
		}
	}
}

func TestSharedFigureUploadQuarantinedFinalURLPublic(t *testing.T) {
	hash := strings.Repeat("f", 64)
	client := New(Config{
		AccountID:       "account123",
		Bucket:          "almeaa-public",
		PrivateBucket:   "almeaa-private",
		PublicBaseURL:   "https://cdn.example",
		AccessKeyID:     "k",
		SecretAccessKey: "s",
		Clock:           fixedClock,
	})
	key := "questions/shared/v1/" + hash + ".webp"
	target, err := client.PresignQuarantinePut(media.QuarantineKeyFor(key), "image/webp", hash, 2048, 15*time.Minute)
	if err != nil {
		t.Fatalf("shared figure quarantine presign put: %v", err)
	}
	if !strings.Contains(target.URL, "/almeaa-private/quarantine/v1/"+key) || target.Headers["Cache-Control"] != privateCacheControl {
		t.Fatalf("expected private quarantine bucket & no-store, got %#v", target)
	}
	if got := client.PublicURL(key); got != "https://cdn.example/"+key {
		t.Fatalf("expected public CDN URL, got %q", got)
	}
}
