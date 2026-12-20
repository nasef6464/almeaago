package identityhttp

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/nasef6464/almeaago/internal/platform/ratelimit"
	"github.com/redis/go-redis/v9"
)

const (
	loginBodyProbeBytes = 8 << 10
	loginIdentifierMax  = 256
)

type failedLoginLimit struct {
	accountIP *ratelimit.Limiter
	ip        *ratelimit.Limiter
}

func newFailedLoginLimit(clients ...*redis.Client) failedLoginLimit {
	var client *redis.Client
	if len(clients) > 0 {
		client = clients[0]
	}
	return failedLoginLimit{
		accountIP: ratelimit.NewWithRedis(30, 10*time.Minute, client, "auth-login-account-ip"),
		ip:        ratelimit.NewWithRedis(300, 10*time.Minute, client, "auth-login-ip"),
	}
}

// Hold a slot before checking credentials to bound simultaneous guesses. Only
// 401 responses consume a slot for the rest of the window. The account+IP key
// keeps one victim's failures from locking out other accounts on a shared
// proxy IP; a separate per-IP ceiling bounds spraying across many accounts.
func (l failedLoginLimit) wrap(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		peer := ratelimit.PeerIP(r)
		account := loginAccountKey(r)
		refundAccount, accountWait := l.accountIP.Reserve(account + "|" + peer)
		if refundAccount == nil {
			writeLoginLimit(w, accountWait)
			return
		}
		refundIP, ipWait := l.ip.Reserve(peer)
		if refundIP == nil {
			refundAccount()
			writeLoginLimit(w, ipWait)
			return
		}
		rec := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		defer func() {
			if rec.Status() != http.StatusUnauthorized {
				refundAccount()
				refundIP()
			}
		}()
		next(rec, r)
	}
}

func writeLoginLimit(w http.ResponseWriter, wait time.Duration) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Retry-After", strconv.FormatInt(int64(max(time.Second, wait+time.Second-1)/time.Second), 10))
	writeJSON(w, http.StatusTooManyRequests, map[string]string{"message": "Too many login attempts. Try again later."})
}

type replayReadCloser struct {
	io.Reader
	io.Closer
}

// loginAccountKey peeks at the submitted identifier and restores the body for
// the credential handler. Missing or malformed bodies fall back to the IP-only
// key, preserving the previous fail-safe behavior.
func loginAccountKey(r *http.Request) string {
	if r.Body == nil {
		return ""
	}
	original := r.Body
	prefix, err := io.ReadAll(io.LimitReader(original, loginBodyProbeBytes))
	r.Body = replayReadCloser{Reader: io.MultiReader(bytes.NewReader(prefix), original), Closer: original}
	if err != nil || len(prefix) == 0 {
		return ""
	}
	var payload struct {
		Email      string `json:"email"`
		Phone      string `json:"phone"`
		NationalID string `json:"nationalId"`
	}
	if json.Unmarshal(prefix, &payload) != nil {
		return ""
	}
	if email := strings.ToLower(strings.TrimSpace(payload.Email)); email != "" {
		return "email:" + clipIdentifier(email)
	}
	for _, candidate := range []struct{ kind, value string }{{"phone", payload.Phone}, {"nid", payload.NationalID}} {
		if digits := digitsOnly(candidate.value); digits != "" {
			return candidate.kind + ":" + clipIdentifier(digits)
		}
	}
	return ""
}

func digitsOnly(value string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsDigit(r) {
			return r
		}
		return -1
	}, value)
}

func clipIdentifier(value string) string {
	if len(value) > loginIdentifierMax {
		return value[:loginIdentifierMax]
	}
	return value
}
