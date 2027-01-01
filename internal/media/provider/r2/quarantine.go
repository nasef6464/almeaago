package r2

import (
	"context"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

// PresignQuarantinePut signs a short-lived PUT into the private quarantine
// namespace only. The declared content length is part of the signature, so
// the storage endpoint itself rejects a body of any other size; content type,
// cache control and the claimed hash metadata are bound the same way. The
// claimed hash is metadata only — completion recomputes the digest from the
// streamed bytes before anything is promoted.
func (c *Client) PresignQuarantinePut(objectKey, mimeType, sha256sum string, sizeBytes int64, expires time.Duration) (media.UploadTarget, error) {
	if !c.Available() || !media.IsQuarantineKey(objectKey) || media.IsDraftFigureKey(objectKey) || sizeBytes <= 0 {
		return media.UploadTarget{}, media.ErrUnavailable
	}
	if expires < time.Minute || expires > time.Hour {
		return media.UploadTarget{}, fmt.Errorf("invalid presign expiry")
	}
	now := c.clock().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := credentialScope(dateStamp)
	contentLength := strconv.FormatInt(sizeBytes, 10)
	signedHeaders := "cache-control;content-length;content-type;host;x-amz-meta-sha256"
	canonicalHeaders := strings.Join([]string{
		"cache-control:" + canonicalHeaderValue(privateCacheControl),
		"content-length:" + contentLength,
		"content-type:" + canonicalHeaderValue(mimeType),
		"host:" + c.host(),
		"x-amz-meta-sha256:" + canonicalHeaderValue(sha256sum),
	}, "\n") + "\n"

	query := url.Values{}
	query.Set("X-Amz-Algorithm", algorithm)
	query.Set("X-Amz-Credential", c.accessKeyID+"/"+scope)
	query.Set("X-Amz-Date", amzDate)
	query.Set("X-Amz-Expires", strconv.FormatInt(int64(expires/time.Second), 10))
	query.Set("X-Amz-SignedHeaders", signedHeaders)

	uri, err := c.canonicalURI(objectKey)
	if err != nil {
		return media.UploadTarget{}, err
	}
	canonicalRequest := strings.Join([]string{
		http.MethodPut,
		uri,
		query.Encode(),
		canonicalHeaders,
		signedHeaders,
		unsignedPayload,
	}, "\n")
	stringToSign := strings.Join([]string{
		algorithm,
		amzDate,
		scope,
		sha256Hex(canonicalRequest),
	}, "\n")
	query.Set("X-Amz-Signature", c.signature(dateStamp, stringToSign))

	return media.UploadTarget{
		URL:    c.endpoint() + uri + "?" + query.Encode(),
		Method: http.MethodPut,
		Headers: map[string]string{
			"Content-Type":      mimeType,
			"Content-Length":    contentLength,
			"Cache-Control":     privateCacheControl,
			"x-amz-meta-sha256": sha256sum,
		},
		ExpiresAt: now.Add(expires),
	}, nil
}

// OpenQuarantineObject streams a quarantined object back to the server for
// byte-level verification. The caller owns and must close the body. The
// returned metadata is descriptive only; verification hashes the stream.
func (c *Client) OpenQuarantineObject(ctx context.Context, objectKey string) (io.ReadCloser, media.ObjectInfo, error) {
	if !media.IsQuarantineKey(objectKey) {
		return nil, media.ObjectInfo{}, media.ErrUnavailable
	}
	resp, err := c.signedRequest(ctx, http.MethodGet, objectKey, nil, true)
	if err != nil {
		return nil, media.ObjectInfo{}, err
	}
	if resp.StatusCode == http.StatusNotFound {
		resp.Body.Close()
		return nil, media.ObjectInfo{}, media.ErrNotFound
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, media.ObjectInfo{}, fmt.Errorf("%w: r2 quarantine get status %d", media.ErrUnavailable, resp.StatusCode)
	}
	size, err := strconv.ParseInt(resp.Header.Get("Content-Length"), 10, 64)
	if err != nil || size < 0 {
		resp.Body.Close()
		return nil, media.ObjectInfo{}, fmt.Errorf("%w: invalid r2 content length", media.ErrUnavailable)
	}
	return resp.Body, media.ObjectInfo{
		Exists:    true,
		SizeBytes: size,
		MimeType:  canonicalMime(resp.Header.Get("Content-Type")),
		SHA256:    strings.ToLower(strings.TrimSpace(resp.Header.Get("X-Amz-Meta-Sha256"))),
	}, nil
}

// BeginStagedObject opens a server-only streaming PUT to a unique staged
// key in the private bucket. The verification stream is written through the
// returned writer; Commit closes the body and waits for storage to confirm,
// Abort tears the request down. No presign is ever issued for a staged key,
// so the bytes that were hashed cannot be swapped before promotion — unlike
// the quarantine key, whose presigned PUT stays reusable until expiry.
//
// The signature binds the declared content length, type, private cache
// policy, claimed-hash metadata, a write-once precondition, and the declared
// SHA-256 as the payload digest, so storage itself rejects a staged body
// that does not hash to the reservation.
func (c *Client) BeginStagedObject(ctx context.Context, stagedKey, mimeType, sha256sum string, sizeBytes int64) (media.StagedObjectWriter, error) {
	if !c.Available() || !media.IsStagedKey(stagedKey) || sizeBytes <= 0 {
		return nil, media.ErrUnavailable
	}
	uri, err := c.canonicalURI(stagedKey)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithCancel(ctx)
	pipeReader, pipeWriter := io.Pipe()
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, c.endpoint()+uri, pipeReader)
	if err != nil {
		cancel()
		return nil, media.ErrUnavailable
	}
	req.ContentLength = sizeBytes
	now := c.clock().UTC()
	stamp, amzDate := now.Format("20060102"), now.Format("20060102T150405Z")
	headers := map[string]string{
		"cache-control":        privateCacheControl,
		"content-length":       strconv.FormatInt(sizeBytes, 10),
		"content-type":         mimeType,
		"host":                 c.host(),
		"if-none-match":        "*",
		"x-amz-content-sha256": sha256sum,
		"x-amz-date":           amzDate,
		"x-amz-meta-sha256":    sha256sum,
	}
	names := make([]string, 0, len(headers))
	for name := range headers {
		names = append(names, name)
	}
	sort.Strings(names)
	var canonical strings.Builder
	for _, name := range names {
		canonical.WriteString(name + ":" + canonicalHeaderValue(headers[name]) + "\n")
		if name != "host" && name != "content-length" {
			req.Header.Set(name, headers[name])
		}
	}
	namesList := strings.Join(names, ";")
	scope := credentialScope(stamp)
	canonicalRequest := strings.Join([]string{http.MethodPut, uri, "", canonical.String(), namesList, sha256sum}, "\n")
	toSign := strings.Join([]string{algorithm, amzDate, scope, sha256Hex(canonicalRequest)}, "\n")
	req.Header.Set("Authorization", algorithm+" Credential="+c.accessKeyID+"/"+scope+", SignedHeaders="+namesList+", Signature="+c.signature(stamp, toSign))

	writer := &stagedObjectWriter{
		pipe:     pipeWriter,
		done:     make(chan error, 1),
		finished: make(chan struct{}),
		cancel:   cancel,
		size:     sizeBytes,
	}
	client := *c.httpClient
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	client.Timeout = 0 // bounded by the caller's context, like the verify read
	go func() {
		resp, err := client.Do(req)
		if err != nil {
			// Unblock a writer still feeding the pipe (early rejection or
			// context cancellation) instead of deadlocking verification.
			_ = pipeWriter.CloseWithError(media.ErrUnavailable)
			writer.done <- media.ErrUnavailable
			return
		}
		defer resp.Body.Close()
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		_ = pipeWriter.CloseWithError(media.ErrUnavailable)
		if resp.StatusCode == http.StatusPreconditionFailed {
			writer.done <- media.ErrConflict
			return
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			writer.done <- fmt.Errorf("%w: r2 staged put status %d", media.ErrUnavailable, resp.StatusCode)
			return
		}
		writer.done <- nil
	}()
	go func() {
		select {
		case <-ctx.Done():
			_ = pipeWriter.CloseWithError(media.ErrUnavailable)
		case <-writer.finished:
		}
	}()
	return writer, nil
}

type stagedObjectWriter struct {
	pipe     *io.PipeWriter
	done     chan error
	finished chan struct{}
	cancel   context.CancelFunc
	size     int64
	written  int64
	closed   bool
}

func (w *stagedObjectWriter) Write(p []byte) (int, error) {
	if w.closed || w.written+int64(len(p)) > w.size {
		return 0, media.ErrUnavailable
	}
	n, err := w.pipe.Write(p)
	w.written += int64(n)
	if err != nil {
		return n, media.ErrUnavailable
	}
	return n, nil
}

func (w *stagedObjectWriter) Commit() error {
	if w.closed {
		return media.ErrUnavailable
	}
	w.closed = true
	defer close(w.finished)
	defer w.cancel()
	if w.written != w.size {
		_ = w.pipe.CloseWithError(media.ErrUnavailable)
		<-w.done //nolint:errcheck // upload result discarded: size mismatch already fails Commit
		return media.ErrUnavailable
	}
	_ = w.pipe.Close()
	return <-w.done
}

func (w *stagedObjectWriter) Abort() error {
	if w.closed {
		return nil
	}
	w.closed = true
	defer close(w.finished)
	defer w.cancel()
	_ = w.pipe.CloseWithError(media.ErrUnavailable)
	<-w.done //nolint:errcheck // upload result discarded: Abort always succeeds
	return nil
}

// PromoteStagedObject copies verified bytes server-side from the private
// staged key to the final key's bucket (public or private by key routing).
// The source is only ever a staged key — never the client-writable
// quarantine key — so the promoted bytes are exactly the verified stream.
// Metadata is replaced with the verified type/hash and the final key's cache
// policy, so nothing uploader-controlled carries over. No client capability
// for the final key is ever issued.
func (c *Client) PromoteStagedObject(ctx context.Context, stagedKey, finalKey, mimeType, sha256sum string) error {
	if !media.IsStagedKey(stagedKey) || media.IsQuarantineKey(finalKey) || media.IsStagedKey(finalKey) || media.IsDraftFigureKey(finalKey) {
		return media.ErrUnavailable
	}
	if c == nil || c.privateBucket == "" {
		return media.ErrUnavailable
	}
	copySource := "/" + url.PathEscape(c.privateBucket) + "/" + escapeKey(stagedKey)
	resp, err := c.signedRequest(ctx, http.MethodPut, finalKey, map[string]string{
		"cache-control":            cacheControlForKey(finalKey),
		"content-type":             mimeType,
		"x-amz-copy-source":        copySource,
		"x-amz-metadata-directive": "REPLACE",
		"x-amz-meta-sha256":        sha256sum,
	}, true)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if err != nil {
		return media.ErrUnavailable
	}
	if resp.StatusCode == http.StatusNotFound {
		return media.ErrNotFound
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("%w: r2 promote status %d", media.ErrUnavailable, resp.StatusCode)
	}
	// S3 CopyObject can report failure inside a 200 response body; only a
	// CopyObjectResult document counts as a completed promotion.
	var result struct {
		XMLName xml.Name `xml:"CopyObjectResult"`
		ETag    string   `xml:"ETag"`
	}
	if err := xml.Unmarshal(body, &result); err != nil || result.XMLName.Local != "CopyObjectResult" {
		return fmt.Errorf("%w: r2 promote did not confirm copy", media.ErrUnavailable)
	}
	return nil
}

// DeleteQuarantineObject removes a quarantined object after promotion (or
// abandonment). A missing object is already the desired state.
func (c *Client) DeleteQuarantineObject(ctx context.Context, objectKey string) error {
	if !media.IsQuarantineKey(objectKey) {
		return media.ErrUnavailable
	}
	return c.deletePrivateObject(ctx, objectKey)
}

// DeleteStagedObject removes a staged object after promotion or failed
// verification. A missing object is already the desired state.
func (c *Client) DeleteStagedObject(ctx context.Context, objectKey string) error {
	if !media.IsStagedKey(objectKey) {
		return media.ErrUnavailable
	}
	return c.deletePrivateObject(ctx, objectKey)
}

func (c *Client) deletePrivateObject(ctx context.Context, objectKey string) error {
	resp, err := c.signedRequest(ctx, http.MethodDelete, objectKey, nil, false)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
	if resp.StatusCode == http.StatusNotFound || (resp.StatusCode >= 200 && resp.StatusCode < 300) {
		return nil
	}
	return fmt.Errorf("%w: r2 quarantine delete status %d", media.ErrUnavailable, resp.StatusCode)
}

// signedRequest issues a SigV4 header-signed request with an empty payload.
// Streaming/promotion calls pass longRunning so the default short client
// timeout does not abort a large verification read or server-side copy; the
// caller's context bounds them instead.
func (c *Client) signedRequest(ctx context.Context, method, objectKey string, extraHeaders map[string]string, longRunning bool) (*http.Response, error) {
	if !c.Available() {
		return nil, media.ErrUnavailable
	}
	uri, err := c.canonicalURI(objectKey)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, method, c.endpoint()+uri, nil)
	if err != nil {
		return nil, media.ErrUnavailable
	}
	now := c.clock().UTC()
	stamp, amzDate := now.Format("20060102"), now.Format("20060102T150405Z")
	headers := map[string]string{
		"host":                 c.host(),
		"x-amz-content-sha256": emptyPayloadSHA,
		"x-amz-date":           amzDate,
	}
	for name, value := range extraHeaders {
		headers[name] = value
	}
	names := make([]string, 0, len(headers))
	for name := range headers {
		names = append(names, name)
	}
	sort.Strings(names)
	var canonical strings.Builder
	for _, name := range names {
		canonical.WriteString(name + ":" + canonicalHeaderValue(headers[name]) + "\n")
		if name != "host" {
			req.Header.Set(name, headers[name])
		}
	}
	namesList := strings.Join(names, ";")
	scope := credentialScope(stamp)
	canonicalRequest := strings.Join([]string{method, uri, "", canonical.String(), namesList, emptyPayloadSHA}, "\n")
	toSign := strings.Join([]string{algorithm, amzDate, scope, sha256Hex(canonicalRequest)}, "\n")
	req.Header.Set("Authorization", algorithm+" Credential="+c.accessKeyID+"/"+scope+", SignedHeaders="+namesList+", Signature="+c.signature(stamp, toSign))
	client := *c.httpClient
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	if longRunning {
		client.Timeout = 0
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, media.ErrUnavailable
	}
	return resp, nil
}
