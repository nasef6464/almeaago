package r2

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	media "github.com/nasef6464/almeaago/internal/media/domain"
	"image"
	"image/jpeg"
	"io"
	"net/http"
	"testing"
)

func TestVerifyUploadedImageBytes(t *testing.T) {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 4, 4)), nil); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name  string
		body  []byte
		valid bool
	}{
		{"jpeg", buf.Bytes(), true}, {"wrong type", bytes.Repeat([]byte("x"), buf.Len()), false}, {"truncated", buf.Bytes()[:buf.Len()-1], false}, {"long", append(bytes.Clone(buf.Bytes()), 1), false}, {"changed", append(bytes.Clone(buf.Bytes()[:buf.Len()-1]), 0), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := New(Config{AccountID: "account123", Bucket: "almeaa-media", PublicBaseURL: "https://cdn.example", AccessKeyID: "k", SecretAccessKey: "s", Clock: fixedClock, HTTPClient: &http.Client{Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
				if req.Method != "GET" {
					t.Fatal(req.Method)
				}
				return &http.Response{StatusCode: 200, ContentLength: -1, Body: io.NopCloser(bytes.NewReader(tc.body))}, nil
			})}})
			info := media.ObjectInfo{SizeBytes: int64(buf.Len()), SHA256: fmt.Sprintf("%x", sha256.Sum256(buf.Bytes())), MimeType: "image/jpeg"}
			if tc.name == "wrong type" {
				info.SHA256 = fmt.Sprintf("%x", sha256.Sum256(tc.body))
			}
			err := c.VerifyImage(context.Background(), "questions/v2/Q-1/"+info.SHA256+".jpg", info)
			if tc.valid && err != nil || !tc.valid && !errors.Is(err, media.ErrConflict) {
				t.Fatalf("verify: %v", err)
			}
		})
	}
}
