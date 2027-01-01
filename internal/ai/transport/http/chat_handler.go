package aihttp

import (
	"encoding/json"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	"github.com/nasef6464/almeaago/internal/platform/ratelimit"
)

// Shared via Redis when available; falls back to process-local counters.
type chatLimits struct {
	guestMinute, guestHour, guestDay, userMinute *ratelimit.Limiter
}

func newChatLimits(guestDaily int, clients ...*redis.Client) chatLimits {
	var client *redis.Client
	if len(clients) > 0 {
		client = clients[0]
	}
	return chatLimits{
		guestMinute: ratelimit.NewWithRedis(5, time.Minute, client, "ai-chat-guest-minute"),
		guestHour:   ratelimit.NewWithRedis(30, time.Hour, client, "ai-chat-guest-hour"),
		guestDay:    ratelimit.NewWithRedis(guestDaily, 24*time.Hour, client, "ai-chat-guest-day"),
		userMinute:  ratelimit.NewWithRedis(20, time.Minute, client, "ai-chat-user-minute"),
	}
}

func guestChatDailyCap() int {
	if v, err := strconv.Atoi(os.Getenv("AI_GUEST_CHAT_DAILY_CAP")); err == nil && v > 0 {
		return v
	}
	return 500
}

func tooManyChats(w http.ResponseWriter, wait time.Duration) {
	secs := int(wait.Seconds()) + 1
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	writeJSON(w, http.StatusTooManyRequests, map[string]string{"message": "Too many chat requests, try again later"})
}

func (h *Handler) studentChat(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	var studentID string
	if h.auth != nil {
		token := identitysession.Token(r)
		if token != "" {
			auth, err := h.auth.Authenticate(r.Context(), token)
			if err == nil {
				// A live session cookie is ambient authority: acting as the
				// student (identity, limits, personalization) requires CSRF,
				// exactly like every other cookie-authenticated write. Guest
				// chat and Bearer-only calls carry no ambient authority.
				if identitysession.CookieToken(r) != "" &&
					h.auth.VerifyCSRF(auth, identitysession.CSRFToken(r)) != nil {
					writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
					return
				}
				studentID = auth.User.ID
			}
		}
	}
	if studentID != "" {
		if ok, wait := h.limits.userMinute.Allow(studentID); !ok {
			tooManyChats(w, wait)
			return
		}
	} else {
		ip := ratelimit.PeerIP(r)
		for _, l := range []*ratelimit.Limiter{h.limits.guestMinute, h.limits.guestHour} {
			if ok, wait := l.Allow(ip); !ok {
				tooManyChats(w, wait)
				return
			}
		}
		if ok, wait := h.limits.guestDay.Allow("all-guests"); !ok {
			tooManyChats(w, wait)
			return
		}
	}

	var payload struct {
		Message        string            `json:"message"`
		TutorSessionID string            `json:"tutorSessionId"`
		Image          *ai.ChatImageData `json:"image"`
		History        []ai.ChatTurn     `json:"history"`
		Context        ai.ChatContext    `json:"context"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request body"})
		return
	}

	resp, err := h.service.StudentChat(r.Context(), studentID, ai.StudentChatInput{
		Message:        payload.Message,
		Image:          payload.Image,
		TutorSessionID: payload.TutorSessionID,
		History:        payload.History,
		Context:        payload.Context,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}
