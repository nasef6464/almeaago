package learninghttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

type Authenticator interface {
	Authenticate(context.Context, string) (identityapp.Authenticated, error)
	VerifyCSRF(identityapp.Authenticated, string) error
}

type Handler struct {
	service       *learningapp.Service
	goals         *learningapp.MasteryGoalService
	auth          Authenticator
	goalCoverage  *learningapp.GoalCoverageService
	participation *learningapp.GoalParticipationService
}

func NewReview(service *learningapp.Service, auth Authenticator) http.Handler {
	h := &Handler{service: service, auth: auth}
	r := chi.NewRouter()
	r.Get("/library", h.library)
	r.Get("/practice", h.practice)
	r.Post("/cards/{cardId}/answer", h.answer)
	r.Put("/questions/{questionId}/saved", h.save)
	r.Delete("/questions/{questionId}/saved", h.unsave)
	return r
}

func NewMastery(service *learningapp.Service, auth Authenticator) http.Handler {
	return NewMasteryWithGoals(service, nil, auth)
}

func NewMasteryWithGoals(service *learningapp.Service, goals *learningapp.MasteryGoalService, auth Authenticator) http.Handler {
	return NewMasteryWithGoalCoverage(service, goals, nil, auth)
}

func NewMasteryWithGoalCoverage(service *learningapp.Service, goals *learningapp.MasteryGoalService, coverage *learningapp.GoalCoverageService, auth Authenticator) http.Handler {
	return NewMasteryWithParticipation(service, goals, coverage, nil, auth)
}

func NewMasteryWithParticipation(service *learningapp.Service, goals *learningapp.MasteryGoalService, coverage *learningapp.GoalCoverageService, participation *learningapp.GoalParticipationService, auth Authenticator) http.Handler {
	h := &Handler{service: service, goals: goals, goalCoverage: coverage, participation: participation, auth: auth}
	r := chi.NewRouter()
	r.Get("/progress", h.progress)
	r.Get("/next-action", h.nextAction)
	r.Get("/readiness", h.readiness)
	r.Get("/goals", h.goalsList)
	r.Post("/goals", h.goalsCreate)
	r.Patch("/goals/{goalId}", h.goalsUpdate)
	if coverage != nil {
		r.Get("/goal-coverage", h.readGoalCoverage)
	}
	if participation != nil {
		r.Get("/goal-participation", h.listGoalParticipations)
		r.Put("/goal-participation", h.joinGoalParticipation)
		r.Delete("/goal-participation", h.withdrawGoalParticipation)
	}
	return r
}

func (h *Handler) authn(w http.ResponseWriter, r *http.Request, csrf bool) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	authenticated, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
		return identityapp.Authenticated{}, false
	}
	if csrf && h.auth.VerifyCSRF(authenticated, r.Header.Get("X-CSRF-Token")) != nil {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
		return identityapp.Authenticated{}, false
	}
	return authenticated, true
}

func parsePositive(raw string) (int, error) {
	if strings.TrimSpace(raw) == "" {
		return 0, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 {
		return 0, learningapp.ErrInvalidInput
	}
	return value, nil
}

func (h *Handler) library(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	page, err := parsePositive(r.URL.Query().Get("page"))
	if err != nil {
		writeError(w, err)
		return
	}
	limit, err := parsePositive(r.URL.Query().Get("limit"))
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.ReviewLibrary(
		r.Context(), authenticated.User, learning.ReviewTab(r.URL.Query().Get("tab")),
		r.URL.Query().Get("pathId"), r.URL.Query().Get("subjectId"), page, limit,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if err := h.service.SetSaved(r.Context(), authenticated.User, chi.URLParam(r, "questionId"), true); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"success": true})
}

func (h *Handler) unsave(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if err := h.service.SetSaved(r.Context(), authenticated.User, chi.URLParam(r, "questionId"), false); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"success": true})
}

func (h *Handler) progress(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	page, err := parsePositive(r.URL.Query().Get("page"))
	if err != nil {
		writeError(w, err)
		return
	}
	limit, err := parsePositive(r.URL.Query().Get("limit"))
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.Progress(
		r.Context(), authenticated.User, r.URL.Query().Get("pathId"),
		r.URL.Query().Get("subjectId"), page, limit,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) readiness(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.Readiness(r.Context(), authenticated.User, r.URL.Query().Get("pathId"), r.URL.Query().Get("subjectId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"readiness": out})
}

func (h *Handler) nextAction(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.NextAction(
		r.Context(), authenticated.User, r.URL.Query().Get("pathId"), r.URL.Query().Get("subjectId"),
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"item": out})
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, learningapp.ErrInvalidInput):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid learning request"})
	case errors.Is(err, learningapp.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
	case errors.Is(err, learningapp.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Learning resource not found"})
	case errors.Is(err, learningapp.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "Learning state conflict"})
	case errors.Is(err, learningapp.ErrNotDue):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "Review item is not due"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func (h *Handler) practice(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	page, err := parsePositive(r.URL.Query().Get("page"))
	if err != nil {
		writeError(w, err)
		return
	}
	limit, err := parsePositive(r.URL.Query().Get("limit"))
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.ReviewPractice(
		r.Context(),
		authenticated.User,
		learning.ReviewTab(r.URL.Query().Get("tab")),
		r.URL.Query().Get("pathId"),
		r.URL.Query().Get("subjectId"),
		page,
		limit,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) answer(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	var in learning.ReviewAnswerWrite
	if !decodeLearningWriteJSON(w, r, &in, 16<<10) {
		return
	}
	out, err := h.service.SubmitReviewAnswer(
		r.Context(),
		authenticated.User,
		chi.URLParam(r, "cardId"),
		in,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"result": out})
}

func (h *Handler) goalsList(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, false)
	if !ok {
		return
	}
	if h.goals == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Mastery goal service unavailable"})
		return
	}
	page, err := parsePositive(r.URL.Query().Get("page"))
	if err != nil {
		writeError(w, err)
		return
	}
	limit, err := parsePositive(r.URL.Query().Get("limit"))
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.goals.List(
		r.Context(),
		authenticated.User,
		r.URL.Query().Get("pathId"),
		r.URL.Query().Get("subjectId"),
		learning.GoalStatus(r.URL.Query().Get("status")),
		page,
		limit,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) goalsCreate(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if h.goals == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Mastery goal service unavailable"})
		return
	}
	var in learning.MasteryGoalWrite
	if !decodeLearningWriteJSON(w, r, &in, 16<<10) {
		return
	}
	out, err := h.goals.Create(r.Context(), authenticated.User, in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"goal": out})
}

func (h *Handler) goalsUpdate(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authn(w, r, true)
	if !ok {
		return
	}
	if h.goals == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Mastery goal service unavailable"})
		return
	}
	var in learning.MasteryGoalPatch
	if !decodeLearningWriteJSON(w, r, &in, 16<<10) {
		return
	}
	out, err := h.goals.Update(r.Context(), authenticated.User, chi.URLParam(r, "goalId"), in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"goal": out})
}
