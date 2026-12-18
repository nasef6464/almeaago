package realtimehttp

import (
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (h *Handler) questions(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	page, err := positiveQuery(r, "page", 1, 10000)
	if err != nil {
		writeError(w, err)
		return
	}
	limit, err := positiveQuery(r, "limit", 30, 50)
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.Questions(
		r.Context(), authenticated.User,
		r.URL.Query().Get("schoolId"),
		r.URL.Query().Get("classId"),
		r.URL.Query().Get("subjectId"),
		r.URL.Query().Get("search"),
		page, limit,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]map[string]any, 0, len(out.Items))
	for _, item := range out.Items {
		items = append(items, map[string]any{
			"id": item.ID, "version": item.Version, "questionType": item.QuestionType,
			"text": item.TextContent, "difficulty": item.Difficulty,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": items, "page": out.Page, "limit": out.Limit, "hasMore": out.HasMore,
	})
}

func (h *Handler) teacherSessions(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	schoolID := strings.TrimSpace(r.URL.Query().Get("schoolId"))
	items, err := h.service.TeacherSessions(r.Context(), authenticated.User, schoolID)
	if err != nil {
		writeError(w, err)
		return
	}
	out := make([]map[string]any, 0, len(items))
	for _, item := range items {
		out = append(out, presentSession(item))
	}
	writeJSON(w, http.StatusOK, map[string]any{"sessions": out})
}

type createSessionPayload struct {
	SchoolID                 string
	ClassID                  string
	SubjectID                string
	QuestionIDs              []string
	ChallengeQuestionIDs     []string
	ChallengeDurationSeconds *int
	Day                      string
	Period                   *int
	PublishedMode            realtime.PublishedMode
}

func (h *Handler) createSession(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload createSessionPayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.Create(r.Context(), authenticated.User, realtimeapp.CreateInput{
		SchoolID: payload.SchoolID, ClassID: payload.ClassID, SubjectID: payload.SubjectID,
		QuestionIDs: payload.QuestionIDs, Day: payload.Day, Period: payload.Period,
		ChallengeQuestionIDs: payload.ChallengeQuestionIDs, ChallengeDurationSeconds: payload.ChallengeDurationSeconds,
		PublishedMode: payload.PublishedMode,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"session": presentSession(out.Session),
		"pin":     out.PIN,
	})
}

func (h *Handler) staffState(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.StaffState(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, presentStaffState(out))
}

type startPayload struct {
	ExpectedRevision int
}

func (h *Handler) startSession(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload startPayload
	if !decodeOptionalJSON(w, r, &payload) {
		return
	}
	out, err := h.service.Start(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), payload.ExpectedRevision)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"session": presentSession(out)})
}

type appendBatchPayload struct {
	Label       string
	QuestionIDs []string
}

func (h *Handler) appendBatch(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload appendBatchPayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.AppendBatch(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"),
		realtimeapp.AppendBatchInput{Label: payload.Label, QuestionIDs: payload.QuestionIDs},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"batch": presentBatch(out)})
}

func (h *Handler) publishQuestion(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	ordinal, err := ordinalParam(r)
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.Publish(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), ordinal)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"session": presentSession(out)})
}

func (h *Handler) revealQuestion(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	ordinal, err := ordinalParam(r)
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.Reveal(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), ordinal)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"question": presentPinned(out)})
}

func (h *Handler) endBatch(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	out, err := h.service.EndBatch(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), chi.URLParam(r, "batchId"),
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"batch": presentBatch(out)})
}
