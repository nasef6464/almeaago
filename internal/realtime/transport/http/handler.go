package realtimehttp

import (
	"context"
	"net/http"
	"net/url"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/redis/go-redis/v9"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type Authenticator interface {
	Authenticate(context.Context, string) (identityapp.Authenticated, error)
	VerifyCSRF(identityapp.Authenticated, string) error
}

type Handler struct {
	service        *realtimeapp.Service
	auth           Authenticator
	stream         realtime.StreamCoordinator
	originPatterns []string
	pinLimit       pinJoinLimit
}

func New(
	service *realtimeapp.Service,
	auth Authenticator,
	stream realtime.StreamCoordinator,
	webOrigin string,
	redisClients ...*redis.Client,
) http.Handler {
	h := &Handler{
		service:        service,
		auth:           auth,
		stream:         stream,
		originPatterns: originPatterns(webOrigin),
		pinLimit:       newPINJoinLimit(redisClients...),
	}
	r := chi.NewRouter()
	r.Get("/questions", h.questions)
	r.Get("/sessions", h.teacherSessions)
	r.Get("/teacher/sessions", h.teacherSessions)
	r.Post("/sessions", h.createSession)
	r.Post("/join", h.joinByPIN)
	r.Post("/join-by-pin", h.joinByPIN)
	r.Get("/student/live-sessions", h.studentLiveSessions)
	r.Get("/parent/sessions", h.parentSessions)
	r.Get("/sessions/{sessionId}", h.staffState)
	r.Post("/sessions/{sessionId}/start", h.startSession)
	r.Post("/sessions/{sessionId}/batches", h.appendBatch)
	r.Post("/sessions/{sessionId}/questions/{ordinal}/publish", h.publishQuestion)
	r.Post("/sessions/{sessionId}/publish/{ordinal}", h.publishQuestion)
	r.Post("/sessions/{sessionId}/questions/{ordinal}/reveal", h.revealQuestion)
	r.Post("/sessions/{sessionId}/reveal/{ordinal}", h.revealQuestion)
	r.Post("/sessions/{sessionId}/batches/{batchId}/end", h.endBatch)
	r.Post("/sessions/{sessionId}/join", h.joinSession)
	r.Get("/sessions/{sessionId}/state", h.studentState)
	r.Get("/sessions/{sessionId}/current", h.studentState)
	r.Put("/sessions/{sessionId}/answers/{ordinal}", h.answer)
	r.Get("/sessions/{sessionId}/aggregate", h.aggregate)
	r.Get("/sessions/{sessionId}/presentation", h.presentation)
	r.Get("/sessions/{sessionId}/attendance", h.attendanceSnapshot)
	r.Patch("/sessions/{sessionId}/attendance/{studentId}", h.attendance)
	r.Patch("/sessions/{sessionId}/participants/{studentId}/attendance", h.attendance)
	r.Get("/sessions/{sessionId}/challenge-state", h.challengeState)
	r.Get("/sessions/{sessionId}/competition", h.competition)
	r.Post("/sessions/{sessionId}/competition/configure", h.configureCompetition)
	r.Post("/sessions/{sessionId}/competition/end", h.endCompetition)
	r.Post("/sessions/{sessionId}/end", h.endSession)
	r.Get("/sessions/{sessionId}/report", h.report)
	r.Get("/sessions/{sessionId}/whiteboard", h.getWhiteboard)
	r.Put("/sessions/{sessionId}/whiteboard", h.saveWhiteboard)
	r.Get("/sessions/{sessionId}/polls/active", h.activePoll)
	r.Post("/sessions/{sessionId}/polls", h.createPoll)
	r.Post("/sessions/{sessionId}/polls/{pollId}/vote", h.votePoll)
	r.Post("/sessions/{sessionId}/polls/{pollId}/close", h.closePoll)
	r.Get("/sessions/{sessionId}/hand-raise", h.raisedHands)
	r.Post("/sessions/{sessionId}/hand-raise", h.raiseHand)
	r.Delete("/sessions/{sessionId}/hand-raise", h.lowerHand)
	r.Post("/sessions/{sessionId}/hand-raise/lower", h.lowerHand)
	r.Post("/sessions/{sessionId}/hand-raise/{studentId}/lower", h.lowerHand)
	r.Delete("/sessions/{sessionId}/hand-raise/{studentId}/lower", h.lowerHand)
	r.Post("/sessions/{sessionId}/remedial-schedule", h.scheduleRemedial)
	r.Get("/remedial-schedules", h.remedialSchedules)
	r.Get("/sessions/{sessionId}/xapi", h.xapiStatements)
	r.Get("/sessions/{sessionId}/stream", h.streamSession)
	return r
}

func originPatterns(raw string) []string {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Host == "" {
		return nil
	}
	return []string{parsed.Scheme + "://" + parsed.Host}
}

func (h *Handler) authenticate(
	w http.ResponseWriter,
	r *http.Request,
	requireCSRF bool,
) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	authenticated, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeIdentityError(w, err)
		return identityapp.Authenticated{}, false
	}
	if requireCSRF && h.auth.VerifyCSRF(authenticated, identitysession.CSRFToken(r)) != nil {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
		return identityapp.Authenticated{}, false
	}
	return authenticated, true
}
