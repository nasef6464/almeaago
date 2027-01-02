package realtimehttp

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/coder/websocket"
	"github.com/go-chi/chi/v5"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// Classroom stream deadlines: a ping every 20s must be answered within 5s,
// every socket write is capped at 5s, and every Redis presence/publish call
// on the stream loop is capped at 5s so a hung Redis cannot stall ping/pong
// or event delivery for the whole class session.
const (
	streamPingInterval    = 20 * time.Second
	streamPingTimeout     = 5 * time.Second
	streamWriteTimeout    = 5 * time.Second
	streamPresenceTimeout = 5 * time.Second
	// streamAuthTimeout bounds one re-authorization check so a hung
	// database cannot stall the stream loop (ping/pong, event writes)
	// behind an unbounded query.
	streamAuthTimeout = 5 * time.Second
	// streamAuthCacheTTL bounds how long a successful re-authorization
	// may be reused for content events on the same connection. Event
	// bursts would otherwise cost one scope query per event per client.
	// Tradeoff, documented: a scope revoked mid-stream stops content
	// delivery within this window after the next content event (an idle
	// stream still closes at the next 20s tick, as before). Presence
	// counts carry no content and stay exempt.
	streamAuthCacheTTL = 3 * time.Second
)

// streamAuthCache is the per-connection re-authorization cache, keyed by
// the authenticated user + classroom session it was granted for. It is
// only touched from the stream loop goroutine. A failed check clears the
// entry, so a later attempt always re-verifies against current scope.
type streamAuthCache struct {
	userID       string
	sessionID    string
	authorizedAt time.Time
	ttl          time.Duration
	now          func() time.Time
}

func newStreamAuthCache() *streamAuthCache {
	return &streamAuthCache{ttl: streamAuthCacheTTL, now: time.Now}
}

func (c *streamAuthCache) authorize(ctx context.Context, userID, sessionID string, check func(context.Context) error) error {
	if c.userID == userID && c.sessionID == sessionID && !c.authorizedAt.IsZero() &&
		c.now().Sub(c.authorizedAt) < c.ttl {
		return nil
	}
	checkCtx, cancel := context.WithTimeout(ctx, streamAuthTimeout)
	err := check(checkCtx)
	cancel()
	if err != nil {
		c.userID, c.sessionID, c.authorizedAt = "", "", time.Time{}
		return err
	}
	c.userID, c.sessionID, c.authorizedAt = userID, sessionID, c.now()
	return nil
}

func boundedStreamCtx(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(ctx, streamPresenceTimeout)
}

func (h *Handler) streamSession(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	sessionID := strings.TrimSpace(chi.URLParam(r, "sessionId"))
	// Authorize before upgrading so forbidden stays an HTTP error; the
	// snapshot itself is read after subscribing (below).
	authCtx, authCancel := context.WithTimeout(r.Context(), streamAuthTimeout)
	authErr := h.service.AuthorizeStream(authCtx, authenticated.User, sessionID)
	authCancel()
	if authErr != nil {
		writeError(w, authErr)
		return
	}
	if h.stream == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Realtime fanout unavailable"})
		return
	}
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: h.originPatterns})
	if err != nil {
		return
	}
	defer conn.Close(websocket.StatusNormalClosure, "")
	conn.SetReadLimit(4 << 10)

	ctx := conn.CloseRead(context.Background())
	subscription, err := h.stream.Subscribe(ctx, sessionID)
	if err != nil {
		_ = conn.Close(websocket.StatusTryAgainLater, "fanout unavailable")
		return
	}
	defer subscription.Close()

	// Subscribe before reading the snapshot: events published while the
	// snapshot is built are queued and delivered after it, instead of being
	// lost in the gap between snapshot and subscription. The snapshot read
	// is also the connect-time authorization check.
	snapshot, err := h.service.StreamSnapshot(r.Context(), authenticated.User, sessionID)
	if err != nil {
		_ = conn.Close(websocket.StatusPolicyViolation, "forbidden")
		return
	}

	role := actorStreamRole(authenticated.User)
	touchCtx, touchCancel := boundedStreamCtx(ctx)
	count, err := h.stream.TouchPresence(touchCtx, sessionID, authenticated.User.ID, role)
	touchCancel()
	if err != nil {
		_ = conn.Close(websocket.StatusTryAgainLater, "presence unavailable")
		return
	}
	publishPresence := func(parent context.Context, count int64) {
		pubCtx, pubCancel := boundedStreamCtx(parent)
		defer pubCancel()
		_ = h.stream.Publish(pubCtx, realtime.StreamEvent{
			Type: "presence.count", SessionID: sessionID, At: time.Now().UTC(),
			Data: map[string]any{"count": count},
		})
	}
	publishPresence(ctx, count)
	defer func() {
		// Detached from the closed socket but still bounded: cleanup must
		// not leak a goroutine on a hung Redis after disconnect.
		removeCtx, removeCancel := boundedStreamCtx(context.Background())
		count, dropErr := h.stream.RemovePresence(removeCtx, sessionID, authenticated.User.ID, role)
		removeCancel()
		if dropErr == nil {
			publishPresence(context.Background(), count)
		}
	}()

	if err = writeSocketJSON(ctx, conn, realtime.StreamEvent{
		Type: "snapshot", SessionID: sessionID, At: time.Now().UTC(), Data: snapshot,
	}); err != nil {
		return
	}
	if err = writeSocketJSON(ctx, conn, realtime.StreamEvent{
		Type: "presence.count", SessionID: sessionID, At: time.Now().UTC(),
		Data: map[string]any{"count": count},
	}); err != nil {
		return
	}

	authCache := newStreamAuthCache()
	reauthorize := func() error {
		return authCache.authorize(ctx, authenticated.User.ID, sessionID, func(checkCtx context.Context) error {
			return h.service.AuthorizeStream(checkCtx, authenticated.User, sessionID)
		})
	}

	ticker := time.NewTicker(streamPingInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err = reauthorize(); err != nil {
				return
			}
			refreshCtx, refreshCancel := boundedStreamCtx(ctx)
			err = h.stream.RefreshPresence(refreshCtx, sessionID, authenticated.User.ID, role)
			refreshCancel()
			if err != nil {
				return
			}
			pingCtx, cancel := context.WithTimeout(ctx, streamPingTimeout)
			err = conn.Ping(pingCtx)
			cancel()
			if err != nil {
				return
			}
		case event, open := <-subscription.Events():
			if !open {
				return
			}
			safe, send := safeStreamEvent(authenticated.User, event)
			if !send {
				continue
			}
			// Scope can be revoked mid-stream; re-verify before delivering
			// anything beyond a presence count.
			if event.Type != "presence.count" {
				if err = reauthorize(); err != nil {
					return
				}
			}
			if err = writeSocketJSON(ctx, conn, safe); err != nil {
				return
			}
		case <-subscription.Errors():
			return
		}
	}
}

func safeStreamEvent(user identity.User, event realtime.StreamEvent) (realtime.StreamEvent, bool) {
	if !user.HasRole(identity.RoleStudent) {
		return event, true
	}
	switch event.Type {
	case "session.started", "question.published", "question.revealed", "batch.ended", "session.ended",
		"presence.count", "competition.updated", "whiteboard.updated", "poll.opened", "poll.updated", "poll.closed":
		return event, true
	case "hand.lowered":
		if data, ok := event.Data.(map[string]any); ok {
			if sid, ok := data["studentId"].(string); ok && sid == user.ID {
				return event, true
			}
		}
		return realtime.StreamEvent{}, false
	default:
		return realtime.StreamEvent{}, false
	}
}

func writeSocketJSON(ctx context.Context, conn *websocket.Conn, value any) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	writeCtx, cancel := context.WithTimeout(ctx, streamWriteTimeout)
	defer cancel()
	return conn.Write(writeCtx, websocket.MessageText, raw)
}

func actorStreamRole(user identity.User) string {
	for _, role := range []identity.Role{
		identity.RoleStudent, identity.RoleTeacher, identity.RoleSupervisor,
		identity.RoleSchoolAdmin, identity.RoleAdmin,
	} {
		if user.HasRole(role) {
			return string(role)
		}
	}
	return "authenticated"
}
