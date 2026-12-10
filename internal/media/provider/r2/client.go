package r2

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

const (
	region              = "auto"
	service             = "s3"
	algorithm           = "AWS4-HMAC-SHA256"
	unsignedPayload     = "UNSIGNED-PAYLOAD"
	emptyPayloadSHA     = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	cacheControl        = "public, max-age=31536000, immutable"
	privateCacheControl = "private, no-store"
)

type Config struct {
	AccountID       string
	Bucket          string
	PrivateBucket   string
	PublicBaseURL   string
	Endpoint        string
	AccessKeyID     string
	SecretAccessKey string
	HTTPClient      *http.Client
	Clock           func() time.Time
}

type Client struct {
	accountID       string
	bucket          string
	privateBucket   string
	publicBaseURL   string
	endpointURL     string
	accessKeyID     string
	secretAccessKey string
	httpClient      *http.Client
	clock           func() time.Time
}

func New(cfg Config) *Client {
	client := cfg.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	clock := cfg.Clock
	if clock == nil {
		clock = time.Now
	}
	return &Client{
		accountID:       strings.TrimSpace(cfg.AccountID),
		bucket:          strings.TrimSpace(cfg.Bucket),
		privateBucket:   strings.TrimSpace(cfg.PrivateBucket),
		publicBaseURL:   strings.TrimRight(strings.TrimSpace(cfg.PublicBaseURL), "/"),
		endpointURL:     strings.TrimRight(strings.TrimSpace(cfg.Endpoint), "/"),
		accessKeyID:     strings.TrimSpace(cfg.AccessKeyID),
		secretAccessKey: cfg.SecretAccessKey,
		httpClient:      client,
		clock:           clock,
	}
}

func (c *Client) Available() bool {
	return c != nil && c.accountID != "" && c.bucket != "" && c.publicBaseURL != "" && c.accessKeyID != "" && c.secretAccessKey != ""
}

func (c *Client) PresignPut(objectKey, mimeType, sha256sum string, expires time.Duration) (media.UploadTarget, error) {
	if !c.Available() {
		return media.UploadTarget{}, media.ErrUnavailable
	}
	if expires < time.Minute || expires > time.Hour {
		return media.UploadTarget{}, fmt.Errorf("invalid presign expiry")
	}

	now := c.clock().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := credentialScope(dateStamp)
	cc := cacheControlForKey(objectKey)
	signedHeaders := "cache-control;content-type;host;x-amz-meta-sha256"
	canonicalHeaders := strings.Join([]string{
		"cache-control:" + canonicalHeaderValue(cc),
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
		URL: c.endpoint() + uri + "?" + query.Encode(),
		Headers: map[string]string{
			"Content-Type":      mimeType,
			"Cache-Control":     cc,
			"x-amz-meta-sha256": sha256sum,
		},
		ExpiresAt: now.Add(expires),
	}, nil
}

// PresignGet issues a short-lived AWS SigV4 presigned GET URL for private object delivery.
func (c *Client) PresignGet(objectKey string, expires time.Duration) (string, error) {
	if !c.Available() {
		return "", media.ErrUnavailable
	}
	if expires < time.Minute || expires > time.Hour {
		return "", fmt.Errorf("invalid presign expiry")
	}

	now := c.clock().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := credentialScope(dateStamp)
	signedHeaders := "host"
	canonicalHeaders := "host:" + c.host() + "\n"

	query := url.Values{}
	query.Set("X-Amz-Algorithm", algorithm)
	query.Set("X-Amz-Credential", c.accessKeyID+"/"+scope)
	query.Set("X-Amz-Date", amzDate)
	query.Set("X-Amz-Expires", strconv.FormatInt(int64(expires/time.Second), 10))
	query.Set("X-Amz-SignedHeaders", signedHeaders)

	uri, err := c.canonicalURI(objectKey)
	if err != nil {
		return "", err
	}
	canonicalRequest := strings.Join([]string{
		http.MethodGet,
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
	return c.endpoint() + uri + "?" + query.Encode(), nil
}

func (c *Client) Head(ctx context.Context, objectKey string) (media.ObjectInfo, error) {
	if !c.Available() {
		return media.ObjectInfo{}, media.ErrUnavailable
	}
	now := c.clock().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := credentialScope(dateStamp)
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	canonicalHeaders := strings.Join([]string{
		"host:" + c.host(),
		"x-amz-content-sha256:" + emptyPayloadSHA,
		"x-amz-date:" + amzDate,
	}, "\n") + "\n"
	uri, err := c.canonicalURI(objectKey)
	if err != nil {
		return media.ObjectInfo{}, err
	}
	canonicalRequest := strings.Join([]string{
		http.MethodHead,
		uri,
		"",
		canonicalHeaders,
		signedHeaders,
		emptyPayloadSHA,
	}, "\n")
	stringToSign := strings.Join([]string{
		algorithm,
		amzDate,
		scope,
		sha256Hex(canonicalRequest),
	}, "\n")
	signature := c.signature(dateStamp, stringToSign)
	authorization := algorithm + " Credential=" + c.accessKeyID + "/" + scope +
		", SignedHeaders=" + signedHeaders + ", Signature=" + signature

	req, err := http.NewRequestWithContext(ctx, http.MethodHead, c.endpoint()+uri, nil)
	if err != nil {
		return media.ObjectInfo{}, err
	}
	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", emptyPayloadSHA)
	req.Header.Set("Authorization", authorization)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return media.ObjectInfo{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return media.ObjectInfo{Exists: false}, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return media.ObjectInfo{}, fmt.Errorf("%w: r2 head status %d", media.ErrUnavailable, resp.StatusCode)
	}
	size, err := strconv.ParseInt(resp.Header.Get("Content-Length"), 10, 64)
	if err != nil || size < 0 {
		return media.ObjectInfo{}, fmt.Errorf("%w: invalid r2 content length", media.ErrUnavailable)
	}
	return media.ObjectInfo{
		Exists:    true,
		SizeBytes: size,
		MimeType:  canonicalMime(resp.Header.Get("Content-Type")),
		SHA256:    strings.ToLower(strings.TrimSpace(resp.Header.Get("X-Amz-Meta-Sha256"))),
	}, nil
}

func isPrivateDocumentKey(objectKey string) bool {
	trimmed := strings.TrimLeft(objectKey, "/")
	return strings.HasPrefix(trimmed, "library/documents/") || strings.HasPrefix(trimmed, "question-sources/")
}

func cacheControlForKey(objectKey string) string {
	if isPrivateDocumentKey(objectKey) {
		return privateCacheControl
	}
	return cacheControl
}

func (c *Client) bucketForKey(objectKey string) (string, error) {
	if isPrivateDocumentKey(objectKey) {
		if c.privateBucket == "" || strings.EqualFold(c.privateBucket, c.bucket) {
			return "", media.ErrUnavailable
		}
		return c.privateBucket, nil
	}
	return c.bucket, nil
}

func (c *Client) PublicURL(objectKey string) string {
	if c == nil || c.publicBaseURL == "" || isPrivateDocumentKey(objectKey) {
		return ""
	}
	return c.publicBaseURL + "/" + escapeKey(objectKey)
}

func (c *Client) endpoint() string {
	if c.endpointURL != "" {
		return c.endpointURL
	}
	return "https://" + c.host()
}

func (c *Client) host() string {
	if c.endpointURL != "" {
		if u, err := url.Parse(c.endpointURL); err == nil && u.Host != "" {
			return u.Host
		}
	}
	return c.accountID + ".r2.cloudflarestorage.com"
}

func (c *Client) canonicalURI(objectKey string) (string, error) {
	bucket, err := c.bucketForKey(objectKey)
	if err != nil {
		return "", err
	}
	return "/" + url.PathEscape(bucket) + "/" + escapeKey(objectKey), nil
}

func escapeKey(objectKey string) string {
	parts := strings.Split(strings.TrimLeft(objectKey, "/"), "/")
	for index := range parts {
		parts[index] = url.PathEscape(parts[index])
	}
	return strings.Join(parts, "/")
}

func credentialScope(dateStamp string) string {
	return dateStamp + "/" + region + "/" + service + "/aws4_request"
}

func (c *Client) signature(dateStamp, stringToSign string) string {
	keyDate := hmacSHA256([]byte("AWS4"+c.secretAccessKey), dateStamp)
	keyRegion := hmacSHA256(keyDate, region)
	keyService := hmacSHA256(keyRegion, service)
	keySigning := hmacSHA256(keyService, "aws4_request")
	return hex.EncodeToString(hmacSHA256(keySigning, stringToSign))
}

func hmacSHA256(key []byte, value string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(value))
	return mac.Sum(nil)
}

func sha256Hex(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

func canonicalHeaderValue(value string) string {
	return strings.Join(strings.Fields(strings.TrimSpace(value)), " ")
}

func canonicalMime(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if index := strings.IndexByte(value, ';'); index >= 0 {
		value = strings.TrimSpace(value[:index])
	}
	return value
}
