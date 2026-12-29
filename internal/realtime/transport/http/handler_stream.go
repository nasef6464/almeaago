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

func (h *Handler) streamSession(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	sessionID := strings.TrimSpace(chi.URLParam(r, "sessionId"))
	snapshot, err := h.service.StreamSnapshot(r.Context(), authenticated.User, sessionID)
	if err != nil {
		writeError(w, err)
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

	role := actorStreamRole(authenticated.User)
	count, err := h.stream.TouchPresence(ctx, sessionID, authenticated.User.ID, role)
	if err != nil {
		_ = conn.Close(websocket.StatusTryAgainLater, "presence unavailable")
		return
	}
	_ = h.stream.Publish(ctx, realtime.StreamEvent{
		Type: "presence.count", SessionID: sessionID, At: time.Now().UTC(),
		Data: map[string]any{"count": count},
	})
	defer func() {
		count, dropErr := h.stream.RemovePresence(context.Background(), sessionID, authenticated.User.ID, role)
		if dropErr == nil {
			_ = h.stream.Publish(context.Background(), realtime.StreamEvent{
				Type: "presence.count", SessionID: sessionID, At: time.Now().UTC(),
				Data: map[string]any{"count": count},
			})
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

	ticker := time.NewTicker(20 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err = h.stream.RefreshPresence(ctx, sessionID, authenticated.User.ID, role); err != nil {
				return
			}
			pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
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
	writeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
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
