package identityhttp

import (
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/nasef6464/almeaago/internal/platform/ratelimit"
)

type failedLoginLimit struct {
	limiter *ratelimit.Limiter
}

func newFailedLoginLimit() failedLoginLimit {
	return failedLoginLimit{limiter: ratelimit.New(30, 10*time.Minute)}
}

// Hold a slot before checking credentials to bound simultaneous guesses. Only
// 401 responses consume a slot for the rest of the window. Password endpoints
// share a budget; the existing per-account lockout is unchanged.
func (l failedLoginLimit) wrap(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		refund, wait := l.limiter.Reserve(ratelimit.PeerIP(r))
		if refund == nil {
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Retry-After", strconv.FormatInt(int64(max(time.Second, wait+time.Second-1)/time.Second), 10))
			writeJSON(w, http.StatusTooManyRequests, map[string]string{"message": "Too many login attempts. Try again later."})
			return
		}
		rec := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		defer func() {
			if rec.Status() != http.StatusUnauthorized {
				refund()
			}
		}()
		next(rec, r)
	}
}
