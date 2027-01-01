package r2

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"sort"
	"strings"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

// PutDraftFigureOnce writes only through the backend and conditions creation on
// the object being absent. A normal presigned PUT cannot mutate this namespace.
func (c *Client) PutDraftFigureOnce(ctx context.Context, key string, data []byte) error {
	resp, err := c.draftRequest(ctx, http.MethodPut, key, data)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusPreconditionFailed {
		return media.ErrConflict
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return media.ErrUnavailable
	}
	return nil
}

func (c *Client) ReadDraftFigure(ctx context.Context, key string, maximum int64) ([]byte, error) {
	if maximum < 1 {
		return nil, media.ErrConflict
	}
	resp, err := c.draftRequest(ctx, http.MethodGet, key, nil)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, media.ErrNotFound
	}
	if resp.StatusCode != http.StatusOK || canonicalMime(resp.Header.Get("Content-Type")) != "image/webp" {
		return nil, media.ErrUnavailable
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maximum+1))
	if err != nil || int64(len(data)) > maximum {
		return nil, media.ErrConflict
	}
	return data, nil
}

// VerifyDraftFigure streams the stored object through SHA-256 with a small
// buffer, proving size and digest without loading a second full copy.
func (c *Client) VerifyDraftFigure(ctx context.Context, key, wantSHA string, wantSize int64) error {
	if wantSize < 1 {
		return media.ErrConflict
	}
	resp, err := c.draftRequest(ctx, http.MethodGet, key, nil)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return media.ErrNotFound
	}
	if resp.StatusCode != http.StatusOK || canonicalMime(resp.Header.Get("Content-Type")) != "image/webp" {
		return media.ErrUnavailable
	}
	digest := sha256.New()
	copied, err := io.Copy(digest, io.LimitReader(resp.Body, wantSize+1))
	if err != nil || copied != wantSize || hex.EncodeToString(digest.Sum(nil)) != wantSHA {
		return media.ErrConflict
	}
	return nil
}

func (c *Client) draftRequest(ctx context.Context, method, key string, data []byte) (*http.Response, error) {
	if !c.Available() || !media.IsDraftFigureKey(key) {
		return nil, media.ErrUnavailable
	}
	uri, err := c.canonicalURI(key)
	if err != nil {
		return nil, err
	}
	// Use the same established SigV4 signing scheme as Head. Sign both the
	// real payload digest and the write-once precondition for PUT.
	req, err := http.NewRequestWithContext(ctx, method, c.endpoint()+uri, bytes.NewReader(data))
	if err != nil {
		return nil, media.ErrUnavailable
	}
	now := c.clock().UTC()
	stamp, amzDate := now.Format("20060102"), now.Format("20060102T150405Z")
	digest := sha256.Sum256(data)
	payload := hex.EncodeToString(digest[:])
	headers := map[string]string{"host": c.host(), "x-amz-content-sha256": payload, "x-amz-date": amzDate}
	if method == http.MethodPut {
		headers["if-none-match"] = "*"
		headers["content-type"] = "image/webp"
		headers["cache-control"] = privateCacheControl
	}
	names := make([]string, 0, len(headers))
	for name := range headers {
		names = append(names, name)
	}
	sort.Strings(names)
	var canonical strings.Builder
	for _, name := range names {
		value := headers[name]
		canonical.WriteString(name + ":" + canonicalHeaderValue(value) + "\n")
		if name != "host" {
			req.Header.Set(name, value)
		}
	}
	namesList := strings.Join(names, ";")
	scope := credentialScope(stamp)
	canonicalRequest := strings.Join([]string{method, uri, "", canonical.String(), namesList, payload}, "\n")
	toSign := strings.Join([]string{algorithm, amzDate, scope, sha256Hex(canonicalRequest)}, "\n")
	req.Header.Set("Authorization", algorithm+" Credential="+c.accessKeyID+"/"+scope+", SignedHeaders="+namesList+", Signature="+c.signature(stamp, toSign))
	client := *c.httpClient
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	resp, err := client.Do(req)
	if err != nil {
		return nil, media.ErrUnavailable
	}
	return resp, nil
}
