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
		r.URL.Query().Get("search"), r.URL.Query().Get("skillId"),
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
	w.Header().Set("Cache-Control", "private, no-store")
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	query := r.URL.Query()
	schoolID := strings.TrimSpace(query.Get("schoolId"))
	evidenceOnly := false
	if values, present := query["evidenceOnly"]; present {
		if query.Get("history") != "true" || len(query["history"]) != 1 || query.Has("reportDays") || len(values) != 1 || (values[0] != "true" && values[0] != "false") {
			writeError(w, realtimeapp.ErrInvalidInput)
			return
		}
		evidenceOnly = values[0] == "true"
	}
	if query.Has("reportDays") {
		days, err := positiveQuery(r, "reportDays", 30, 60)
		if err != nil {
			writeError(w, err)
			return
		}
		page, err := positiveQuery(r, "page", 1, 1000)
		if err != nil {
			writeError(w, err)
			return
		}
		report, err := h.service.PeriodReport(r.Context(), authenticated.User, realtime.PeriodReportFilter{SchoolID: schoolID, ClassID: r.URL.Query().Get("classId"), SubjectID: r.URL.Query().Get("subjectId"), StudentID: r.URL.Query().Get("studentId"), Days: days, Page: page})
		if err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"period": report})
		return
	}
	if r.URL.Query().Has("history") {
		if r.URL.Query().Get("history") != "true" {
			writeError(w, realtimeapp.ErrInvalidInput)
			return
		}
		page, e := positiveQuery(r, "page", 1, 1000)
		if e != nil {
			writeError(w, e)
			return
		}
		days := 0
		if r.URL.Query().Has("historyDays") {
			days, e = positiveQuery(r, "historyDays", 1, 60)
			if e != nil {
				writeError(w, e)
				return
			}
		}
		result, e := h.service.StaffSessionHistory(r.Context(), authenticated.User, realtime.SessionHistoryFilter{SchoolID: schoolID, ClassID: r.URL.Query().Get("classId"), SubjectID: r.URL.Query().Get("subjectId"), Page: page, Days: days, EvidenceOnly: evidenceOnly})
		if e != nil {
			writeError(w, e)
			return
		}
		sessions := make([]map[string]any, 0, len(result.Sessions))
		for _, item := range result.Sessions {
			sessions = append(sessions, presentSession(item))
		}
		writeJSON(w, http.StatusOK, map[string]any{"sessions": sessions, "page": result.Page, "hasMore": result.HasMore})
		return
	}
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
		IdempotencyKey: r.Header.Get("Idempotency-Key"),
		SchoolID:       payload.SchoolID, ClassID: payload.ClassID, SubjectID: payload.SubjectID,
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
