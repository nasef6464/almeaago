// Package local is a development-only filesystem media provider. It
// implements the same quarantine contract as R2: clients only ever receive a
// signed, expiring capability for the private quarantine namespace, bytes
// are verified server-side into a staged copy, and only that copy is
// promoted to the final key. Config refuses this provider outside
// development/test/local environments.
package local

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

const routePrefix = "/api/v1/dev-media"

type Config struct {
	Dir     string
	BaseURL string
	Secret  string
	Clock   func() time.Time
}

type Client struct {
	dir     string
	baseURL string
	secret  []byte
	clock   func() time.Time
}

func New(cfg Config) *Client {
	clock := cfg.Clock
	if clock == nil {
		clock = time.Now
	}
	secret := cfg.Secret
	return &Client{
		dir:     strings.TrimSpace(cfg.Dir),
		baseURL: strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/"),
		secret:  []byte(secret),
		clock:   clock,
	}
}

func (c *Client) Available() bool {
	return c != nil && c.dir != "" && c.baseURL != "" && len(c.secret) >= 16
}

// PresignPut is disabled exactly like R2: no client capability for final keys.
func (c *Client) PresignPut(string, string, string, time.Duration) (media.UploadTarget, error) {
	return media.UploadTarget{}, media.ErrUnavailable
}

func (c *Client) PublicURL(objectKey string) string {
	if !c.Available() || media.IsPrivateObjectKey(objectKey) {
		return ""
	}
	return c.baseURL + routePrefix + "/public/" + escapeKey(objectKey)
}

func (c *Client) PresignGet(objectKey string, expires time.Duration) (string, error) {
	if !c.Available() || media.IsDraftFigureKey(objectKey) || media.IsQuarantineKey(objectKey) || media.IsStagedKey(objectKey) {
		return "", media.ErrUnavailable
	}
	if expires < time.Minute || expires > time.Hour {
		return "", fmt.Errorf("invalid presign expiry")
	}
	return c.signedURL(http.MethodGet, objectKey, "", "", 0, expires), nil
}

func (c *Client) PresignQuarantinePut(objectKey, mimeType, sha string, sizeBytes int64, expires time.Duration) (media.UploadTarget, error) {
	if !c.Available() || !media.IsQuarantineKey(objectKey) || sizeBytes <= 0 {
		return media.UploadTarget{}, media.ErrUnavailable
	}
	return media.UploadTarget{
		URL:       c.signedURL(http.MethodPut, objectKey, mimeType, sha, sizeBytes, expires),
		Method:    http.MethodPut,
		Headers:   map[string]string{"Content-Type": mimeType},
		ExpiresAt: c.clock().UTC().Add(expires),
	}, nil
}

func (c *Client) signedURL(method, key, mimeType, sha string, size int64, expires time.Duration) string {
	exp := c.clock().UTC().Add(expires).Unix()
	q := url.Values{}
	q.Set("exp", strconv.FormatInt(exp, 10))
	if mimeType != "" {
		q.Set("mime", mimeType)
	}
	if sha != "" {
		q.Set("sha", sha)
	}
	if size > 0 {
		q.Set("size", strconv.FormatInt(size, 10))
	}
	q.Set("sig", c.sign(method, key, mimeType, sha, size, exp))
	return c.baseURL + routePrefix + "/signed/" + escapeKey(key) + "?" + q.Encode()
}

func (c *Client) sign(method, key, mimeType, sha string, size, exp int64) string {
	mac := hmac.New(sha256.New, c.secret)
	fmt.Fprintf(mac, "%s\n%s\n%s\n%s\n%d\n%d", method, key, mimeType, sha, size, exp)
	return hex.EncodeToString(mac.Sum(nil))
}

func (c *Client) pathFor(key string) (string, error) {
	clean := strings.TrimLeft(strings.TrimSpace(key), "/")
	if clean == "" || strings.Contains(clean, "\\") {
		return "", media.ErrUnavailable
	}
	for _, part := range strings.Split(clean, "/") {
		if part == "" || part == "." || part == ".." {
			return "", media.ErrUnavailable
		}
	}
	root, err := filepath.Abs(c.dir)
	if err != nil {
		return "", err
	}
	full := filepath.Join(root, filepath.FromSlash(clean))
	if full != root && !strings.HasPrefix(full, root+string(os.PathSeparator)) {
		return "", media.ErrUnavailable
	}
	return full, nil
}

func (c *Client) Head(_ context.Context, objectKey string) (media.ObjectInfo, error) {
	path, err := c.pathFor(objectKey)
	if err != nil {
		return media.ObjectInfo{}, err
	}
	info, err := os.Stat(path)
	if os.IsNotExist(err) {
		return media.ObjectInfo{Exists: false}, nil
	}
	if err != nil {
		return media.ObjectInfo{}, err
	}
	mimeType, sha := readMeta(path)
	return media.ObjectInfo{Exists: true, SizeBytes: info.Size(), MimeType: mimeType, SHA256: sha}, nil
}

func metaPath(path string) string { return path + ".meta" }

// writeMeta writes the sidecar for a path already resolved by pathFor
// (root-containment validated) or derived from such a path by a caller in
// this package; it never receives a raw client-supplied key.
func writeMeta(path, mimeType, sha string) error {
	return os.WriteFile(metaPath(path), []byte(mimeType+"\n"+sha+"\n"), 0o600) //nolint:gosec // G703: path is pathFor-validated, see above
}

func readMeta(path string) (string, string) {
	data, err := os.ReadFile(metaPath(path))
	if err != nil {
		return "", ""
	}
	parts := strings.Split(strings.TrimSpace(string(data)), "\n")
	if len(parts) != 2 {
		return "", ""
	}
	return parts[0], parts[1]
}

func (c *Client) OpenQuarantineObject(_ context.Context, objectKey string) (io.ReadCloser, media.ObjectInfo, error) {
	if !media.IsQuarantineKey(objectKey) {
		return nil, media.ObjectInfo{}, media.ErrUnavailable
	}
	path, err := c.pathFor(objectKey)
	if err != nil {
		return nil, media.ObjectInfo{}, err
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, media.ObjectInfo{}, err
	}
	info, err := file.Stat()
	if err != nil {
		_ = file.Close()
		return nil, media.ObjectInfo{}, err
	}
	mimeType, sha := readMeta(path)
	return file, media.ObjectInfo{Exists: true, SizeBytes: info.Size(), MimeType: mimeType, SHA256: sha}, nil
}

type stagedWriter struct {
	file *os.File
	path string
	mime string
	sha  string
}

func (w *stagedWriter) Write(p []byte) (int, error) { return w.file.Write(p) }
func (w *stagedWriter) Commit() error {
	if err := w.file.Close(); err != nil {
		return err
	}
	return writeMeta(w.path, w.mime, w.sha)
}
func (w *stagedWriter) Abort() error {
	_ = w.file.Close()
	_ = os.Remove(metaPath(w.path))
	return os.Remove(w.path)
}

func (c *Client) BeginStagedObject(_ context.Context, stagedKey, mimeType, sha string, _ int64) (media.StagedObjectWriter, error) {
	if !media.IsStagedKey(stagedKey) {
		return nil, media.ErrUnavailable
	}
	path, err := c.pathFor(stagedKey)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return nil, err
	}
	return &stagedWriter{file: file, path: path, mime: mimeType, sha: sha}, nil
}

func (c *Client) PromoteStagedObject(_ context.Context, stagedKey, finalKey, mimeType, sha string) error {
	if !media.IsStagedKey(stagedKey) || media.IsQuarantineKey(finalKey) || media.IsStagedKey(finalKey) {
		return media.ErrUnavailable
	}
	src, err := c.pathFor(stagedKey)
	if err != nil {
		return err
	}
	dst, err := c.pathFor(finalKey)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
		return err
	}
	tmp := dst + ".promote-tmp"
	data, err := os.ReadFile(src)
	if err != nil {
		return err
	}
	if err := os.WriteFile(tmp, data, 0o600); err != nil { //nolint:gosec // G703: tmp derives from dst, resolved by pathFor above
		return err
	}
	if err := os.Rename(tmp, dst); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return writeMeta(dst, mimeType, sha)
}

func (c *Client) DeleteQuarantineObject(_ context.Context, objectKey string) error {
	if !media.IsQuarantineKey(objectKey) {
		return media.ErrUnavailable
	}
	return c.remove(objectKey)
}

func (c *Client) DeleteStagedObject(_ context.Context, objectKey string) error {
	if !media.IsStagedKey(objectKey) {
		return media.ErrUnavailable
	}
	return c.remove(objectKey)
}

func (c *Client) remove(key string) error {
	path, err := c.pathFor(key)
	if err != nil {
		return err
	}
	_ = os.Remove(metaPath(path))
	err = os.Remove(path)
	if os.IsNotExist(err) {
		return nil
	}
	return err
}

// Handler serves signed quarantine PUT / private GET and public final GET.
// It must only be mounted when the local provider is selected (dev only).
func (c *Client) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Almeaa-Dev-Media", "local-development-only")
		path := strings.TrimPrefix(r.URL.Path, routePrefix)
		switch {
		case strings.HasPrefix(path, "/public/"):
			key, err := url.PathUnescape(strings.TrimPrefix(path, "/public/"))
			if err != nil || media.IsPrivateObjectKey(key) || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
				http.NotFound(w, r)
				return
			}
			c.serve(w, r, key, "public, max-age=31536000, immutable")
		case strings.HasPrefix(path, "/signed/"):
			key, err := url.PathUnescape(strings.TrimPrefix(path, "/signed/"))
			if err != nil || !c.validSignature(r, key) {
				http.Error(w, "invalid or expired dev-media signature", http.StatusForbidden)
				return
			}
			if r.Method == http.MethodPut {
				c.receiveQuarantine(w, r, key)
				return
			}
			if r.Method == http.MethodGet || r.Method == http.MethodHead {
				if media.IsQuarantineKey(key) || media.IsStagedKey(key) || media.IsDraftFigureKey(key) {
					http.NotFound(w, r)
					return
				}
				c.serve(w, r, key, "private, no-store")
				return
			}
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		default:
			http.NotFound(w, r)
		}
	})
}

func (c *Client) validSignature(r *http.Request, key string) bool {
	q := r.URL.Query()
	exp, err := strconv.ParseInt(q.Get("exp"), 10, 64)
	if err != nil || c.clock().UTC().Unix() > exp {
		return false
	}
	size, _ := strconv.ParseInt(q.Get("size"), 10, 64)
	want := c.sign(r.Method, key, q.Get("mime"), q.Get("sha"), size, exp)
	return hmac.Equal([]byte(want), []byte(q.Get("sig")))
}

func (c *Client) receiveQuarantine(w http.ResponseWriter, r *http.Request, key string) {
	if !media.IsQuarantineKey(key) {
		http.NotFound(w, r)
		return
	}
	size, err := strconv.ParseInt(r.URL.Query().Get("size"), 10, 64)
	if err != nil || size <= 0 || r.ContentLength != size {
		http.Error(w, "content length must match signed size", http.StatusBadRequest)
		return
	}
	path, err := c.pathFor(key)
	if err != nil {
		http.Error(w, "invalid key", http.StatusBadRequest)
		return
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		http.Error(w, "local media unavailable", http.StatusServiceUnavailable)
		return
	}
	tmp := path + ".upload-tmp"
	file, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		http.Error(w, "local media unavailable", http.StatusServiceUnavailable)
		return
	}
	written, copyErr := io.Copy(file, io.LimitReader(r.Body, size+1))
	closeErr := file.Close()
	if copyErr != nil || closeErr != nil || written != size {
		_ = os.Remove(tmp)
		http.Error(w, "upload size mismatch", http.StatusBadRequest)
		return
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		http.Error(w, "local media unavailable", http.StatusServiceUnavailable)
		return
	}
	_ = writeMeta(path, r.URL.Query().Get("mime"), r.URL.Query().Get("sha"))
	w.WriteHeader(http.StatusNoContent)
}

func (c *Client) serve(w http.ResponseWriter, r *http.Request, key, cache string) {
	path, err := c.pathFor(key)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	file, err := os.Open(path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	mimeType, _ := readMeta(path)
	if mimeType != "" {
		w.Header().Set("Content-Type", mimeType)
	}
	w.Header().Set("Cache-Control", cache)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, filepath.Base(path), info.ModTime(), file)
}

func escapeKey(key string) string {
	parts := strings.Split(strings.TrimLeft(key, "/"), "/")
	for i := range parts {
		parts[i] = url.PathEscape(parts[i])
	}
	return strings.Join(parts, "/")
}

// PutDraftFigureOnce mirrors R2 draft figures: private, write-once.
func (c *Client) PutDraftFigureOnce(_ context.Context, key string, data []byte) error {
	if !c.Available() || !media.IsDraftFigureKey(key) {
		return media.ErrUnavailable
	}
	path, err := c.pathFor(key)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return media.ErrUnavailable
	}
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if os.IsExist(err) {
		return media.ErrConflict
	}
	if err != nil {
		return media.ErrUnavailable
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		return media.ErrUnavailable
	}
	return f.Close()
}

func (c *Client) ReadDraftFigure(_ context.Context, key string, maximum int64) ([]byte, error) {
	if !c.Available() || !media.IsDraftFigureKey(key) || maximum < 1 {
		return nil, media.ErrUnavailable
	}
	path, err := c.pathFor(key)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(path)
	if os.IsNotExist(err) {
		return nil, media.ErrNotFound
	}
	if err != nil {
		return nil, media.ErrUnavailable
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maximum+1))
	if err != nil || int64(len(data)) > maximum {
		return nil, media.ErrConflict
	}
	return data, nil
}

// VerifyDraftFigure streams the stored file through SHA-256 with a small
// buffer, mirroring the R2 read-back check without a second full copy.
func (c *Client) VerifyDraftFigure(_ context.Context, key, wantSHA string, wantSize int64) error {
	if !c.Available() || !media.IsDraftFigureKey(key) || wantSize < 1 {
		return media.ErrUnavailable
	}
	path, err := c.pathFor(key)
	if err != nil {
		return err
	}
	f, err := os.Open(path)
	if os.IsNotExist(err) {
		return media.ErrNotFound
	}
	if err != nil {
		return media.ErrUnavailable
	}
	defer f.Close()
	digest := sha256.New()
	copied, err := io.Copy(digest, io.LimitReader(f, wantSize+1))
	if err != nil || copied != wantSize || hex.EncodeToString(digest.Sum(nil)) != wantSHA {
		return media.ErrConflict
	}
	return nil
}
