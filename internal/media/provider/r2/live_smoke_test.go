package r2

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	media "github.com/nasef6464/almeaago/internal/media/domain"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

type liveSmokeEvidence struct {
	CheckedAt      string `json:"checkedAt"`
	ObjectKey      string `json:"objectKey"`
	Bytes          int    `json:"bytes"`
	SHA256         string `json:"sha256"`
	PutStatus      int    `json:"putStatus"`
	QuarantineKey  string `json:"quarantineKey"`
	QuarantineSHA  bool   `json:"quarantineShaMatches"`
	Promoted       bool   `json:"promoted"`
	QuarantineGone bool   `json:"quarantineDeleted"`
	HeadExists     bool   `json:"headExists"`
	HeadBytes      int64  `json:"headBytes"`
	HeadMimeType   string `json:"headMimeType"`
	HeadSHAMatches bool   `json:"headShaMatches"`
	GetStatus      int    `json:"getStatus"`
	GetMatches     bool   `json:"getMatches"`
	PublicURLSet   bool   `json:"publicUrlSet"`
	PublicStatus   int    `json:"publicStatus"`
	PublicMatches  bool   `json:"publicMatches"`
}

// TestLiveR2Smoke exercises the production R2 client against the configured
// non-production test bucket. It is inert unless R2_LIVE_SMOKE=1 is set by the
// manual GitHub workflow; no secret value is written to logs or evidence.
func TestLiveR2Smoke(t *testing.T) {
	if os.Getenv("R2_LIVE_SMOKE") != "1" {
		t.Skip("R2_LIVE_SMOKE=1 is required (manual GitHub workflow)")
	}
	key := strings.TrimSpace(os.Getenv("R2_SMOKE_KEY"))
	if !strings.HasPrefix(key, "questions/v2/QF8C-R2-SMOKE-") || !strings.HasSuffix(key, ".png") {
		t.Fatalf("R2_SMOKE_KEY must be a unique questions/v2/QF8C-R2-SMOKE-*.png key")
	}
	client := New(Config{
		AccountID: os.Getenv("R2_ACCOUNT_ID"), Bucket: os.Getenv("R2_BUCKET"),
		PrivateBucket: os.Getenv("R2_PRIVATE_BUCKET"),
		PublicBaseURL: os.Getenv("R2_PUBLIC_BASE_URL"), Endpoint: os.Getenv("R2_ENDPOINT"),
		AccessKeyID: os.Getenv("R2_ACCESS_KEY_ID"), SecretAccessKey: os.Getenv("R2_SECRET_ACCESS_KEY"),
		HTTPClient: &http.Client{Timeout: 30 * time.Second},
	})
	if !client.Available() {
		t.Fatal("R2 client is unavailable: required R2_* configuration (including a distinct R2_PRIVATE_BUCKET) is missing")
	}
	// A valid 1x1 transparent PNG; deterministic and synthetic.
	payload, err := hex.DecodeString("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63600000000200015e2d9b0000000049454e44ae426082")
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256(payload)
	shaHex := hex.EncodeToString(digest[:])
	ctx := context.Background()
	// Direct uploads only ever receive a quarantine capability bound to the
	// declared content length; the final key is written by server-side copy.
	quarantineKey := "quarantine/v1/" + key
	target, err := client.PresignQuarantinePut(quarantineKey, "image/png", shaHex, int64(len(payload)), 5*time.Minute)
	if err != nil {
		t.Fatalf("presign quarantine put: %v", err)
	}
	putReq, err := http.NewRequestWithContext(ctx, http.MethodPut, target.URL, bytes.NewReader(payload))
	if err != nil {
		t.Fatal(err)
	}
	for name, value := range target.Headers {
		putReq.Header.Set(name, value)
	}
	putResp, err := http.DefaultClient.Do(putReq)
	if err != nil {
		t.Fatalf("r2 put: %v", err)
	}
	putBody, _ := io.ReadAll(io.LimitReader(putResp.Body, 2048))
	putResp.Body.Close()
	putStatus := putResp.StatusCode
	if putStatus != http.StatusOK {
		t.Fatalf("r2 put status %d: %s", putStatus, string(putBody))
	}
	quarantineBody, quarantineInfo, err := client.OpenQuarantineObject(ctx, quarantineKey)
	if err != nil {
		t.Fatalf("open quarantine object: %v", err)
	}
	quarantined, err := io.ReadAll(quarantineBody)
	quarantineBody.Close()
	if err != nil || !bytes.Equal(quarantined, payload) || quarantineInfo.SizeBytes != int64(len(payload)) {
		t.Fatalf("quarantine bytes mismatch: size=%d err=%v", quarantineInfo.SizeBytes, err)
	}
	quarantineDigest := sha256.Sum256(quarantined)
	quarantineSHAMatches := hex.EncodeToString(quarantineDigest[:]) == shaHex
	if !quarantineSHAMatches {
		t.Fatal("quarantine streamed SHA-256 mismatch")
	}
	// Promotion copies the server-only staged object (the exact verified
	// stream), never the client-writable quarantine key.
	stagedKey := media.StagedKeyFor(key, "live-smoke")
	staged, err := client.BeginStagedObject(ctx, stagedKey, "image/png", shaHex, int64(len(payload)))
	if err != nil {
		t.Fatalf("begin staged object: %v", err)
	}
	if _, err := staged.Write(quarantined); err != nil {
		t.Fatalf("write staged object: %v", err)
	}
	if err := staged.Commit(); err != nil {
		t.Fatalf("commit staged object: %v", err)
	}
	if err := client.PromoteStagedObject(ctx, stagedKey, key, "image/png", shaHex); err != nil {
		t.Fatalf("promote staged object: %v", err)
	}
	if err := client.DeleteQuarantineObject(ctx, quarantineKey); err != nil {
		t.Fatalf("delete quarantine object: %v", err)
	}
	if err := client.DeleteStagedObject(ctx, stagedKey); err != nil {
		t.Fatalf("delete staged object: %v", err)
	}
	_, _, err = client.OpenQuarantineObject(ctx, quarantineKey)
	quarantineGone := err != nil
	if !quarantineGone {
		t.Fatal("quarantine object still readable after delete")
	}
	head, err := client.Head(ctx, key)
	if err != nil {
		t.Fatalf("r2 head: %v", err)
	}
	if !head.Exists || head.SizeBytes != int64(len(payload)) || head.MimeType != "image/png" || head.SHA256 != shaHex {
		t.Fatalf("r2 head mismatch: exists=%v size=%d mime=%q shaMatches=%v", head.Exists, head.SizeBytes, head.MimeType, head.SHA256 == shaHex)
	}
	getURL, err := client.PresignGet(key, 2*time.Minute)
	if err != nil {
		t.Fatalf("presign get: %v", err)
	}
	getResp, err := http.Get(getURL)
	if err != nil {
		t.Fatalf("r2 signed get: %v", err)
	}
	got, _ := io.ReadAll(getResp.Body)
	getResp.Body.Close()
	getStatus := getResp.StatusCode
	getMatches := bytes.Equal(got, payload)
	if getStatus != http.StatusOK || !getMatches {
		t.Fatalf("r2 signed get failed: status=%d bytesMatch=%v", getStatus, getMatches)
	}
	evidence := liveSmokeEvidence{
		CheckedAt: time.Now().UTC().Format(time.RFC3339), ObjectKey: key, Bytes: len(payload), SHA256: shaHex,
		PutStatus: putStatus, QuarantineKey: quarantineKey, QuarantineSHA: quarantineSHAMatches,
		Promoted: true, QuarantineGone: quarantineGone,
		HeadExists: head.Exists, HeadBytes: head.SizeBytes, HeadMimeType: head.MimeType,
		HeadSHAMatches: head.SHA256 == shaHex, GetStatus: getStatus, GetMatches: getMatches,
	}
	if publicURL := client.PublicURL(key); publicURL != "" {
		evidence.PublicURLSet = true
		publicResp, err := http.Get(publicURL)
		if err != nil {
			t.Fatalf("r2 public get: %v", err)
		}
		publicBody, _ := io.ReadAll(publicResp.Body)
		publicResp.Body.Close()
		evidence.PublicStatus = publicResp.StatusCode
		evidence.PublicMatches = bytes.Equal(publicBody, payload)
		if publicResp.StatusCode != http.StatusOK || !evidence.PublicMatches {
			t.Fatalf("r2 public read failed: status=%d bytesMatch=%v", publicResp.StatusCode, evidence.PublicMatches)
		}
	} else {
		t.Fatal("R2 public base URL is not configured")
	}
	if path := os.Getenv("R2_SMOKE_EVIDENCE"); path != "" {
		raw, _ := json.MarshalIndent(evidence, "", "  ")
		if err := os.WriteFile(path, append(raw, '\n'), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	fmt.Printf("R2 live smoke passed: key=%s bytes=%d put=%d head=%v signedGet=%d publicGet=%d\n", key, len(payload), putStatus, head.Exists, getStatus, evidence.PublicStatus)
}
