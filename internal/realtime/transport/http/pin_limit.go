package realtimehttp

import (
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/nasef6464/almeaago/internal/platform/ratelimit"
)

// Failed PIN joins are rate limited: a 6-digit PIN is guessable by an
// authenticated student without a budget. Only failures consume the budget
// (successful joins refund), so a whole class joining at once is unaffected.
// The per-account budget bounds targeted guessing; the per-IP ceiling is
// deliberately high because a school shares one NAT address.
type pinJoinLimit struct {
	account *ratelimit.Limiter
	ip      *ratelimit.Limiter
}

func newPINJoinLimit(clients ...*redis.Client) pinJoinLimit {
	var client *redis.Client
	if len(clients) > 0 {
		client = clients[0]
	}
	return pinJoinLimit{
		account: ratelimit.NewWithRedis(10, 10*time.Minute, client, "classroom-pin-account"),
		ip:      ratelimit.NewWithRedis(600, 10*time.Minute, client, "classroom-pin-ip"),
	}
}

// reserve holds one slot in both budgets before the PIN is checked, so
// concurrent guesses cannot all slip past. The returned refund must be
// called when the join succeeds.
func (l pinJoinLimit) reserve(r *http.Request, accountID string) (refund func(), wait time.Duration) {
	peer := ratelimit.PeerIP(r)
	refundAccount, accountWait := l.account.Reserve(accountID + "|" + peer)
	if refundAccount == nil {
		return nil, accountWait
	}
	refundIP, ipWait := l.ip.Reserve(peer)
	if refundIP == nil {
		refundAccount()
		return nil, ipWait
	}
	return func() {
		refundAccount()
		refundIP()
	}, 0
}

func writePINLimit(w http.ResponseWriter, wait time.Duration) {
	seconds := int(math.Ceil(wait.Seconds()))
	if seconds < 1 {
		seconds = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	writeJSON(w, http.StatusTooManyRequests, map[string]string{
		"message": "Too many PIN attempts; wait and try again",
	})
}
