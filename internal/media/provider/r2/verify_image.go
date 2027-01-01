package r2

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"strings"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

// A direct PUT supplies its own metadata. Read the object before activation
// and bound the stream to the already checked reservation size plus one.
func (c *Client) VerifyImage(ctx context.Context, key string, info media.ObjectInfo) error {
	if info.SizeBytes <= 0 {
		return media.ErrConflict
	}
	url, err := c.PresignGet(key, time.Minute)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return media.ErrUnavailable
	}
	req.Header.Set("Accept-Encoding", "identity")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return media.ErrUnavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return media.ErrUnavailable
	}
	if resp.ContentLength > 0 && resp.ContentLength != info.SizeBytes {
		return media.ErrConflict
	}
	hash := sha256.New()
	stream := io.TeeReader(io.LimitReader(resp.Body, info.SizeBytes+1), hash)
	var header [512]byte
	n, err := io.ReadFull(stream, header[:])
	if err != nil && err != io.ErrUnexpectedEOF && err != io.EOF {
		return media.ErrUnavailable
	}
	if http.DetectContentType(header[:n]) != info.MimeType {
		return media.ErrConflict
	}
	rest, err := io.Copy(io.Discard, stream)
	if err != nil {
		return media.ErrUnavailable
	}
	if int64(n)+rest != info.SizeBytes || !strings.EqualFold(hex.EncodeToString(hash.Sum(nil)), info.SHA256) {
		return media.ErrConflict
	}
	return nil
}
