package realtimehttp

import (
	"encoding/json"
	"github.com/go-chi/chi/v5"
	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
	"net/http"
	"strings"
)

func (h *Handler) activePoll(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.ActivePoll(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	if out == nil {
		writeJSON(w, http.StatusOK, map[string]any{"poll": nil})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"poll": presentPoll(*out)})
}

type createPollPayload struct {
	Type               realtime.PollType
	Prompt             string
	Options            []string
	CorrectOptionIndex *int
	TimeLimitSeconds   int
}

func (h *Handler) createPoll(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload createPollPayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.CreatePoll(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"),
		realtimeapp.CreatePollInput{
			Type:               payload.Type,
			Prompt:             payload.Prompt,
			Options:            payload.Options,
			CorrectOptionIndex: payload.CorrectOptionIndex,
			TimeLimitSeconds:   payload.TimeLimitSeconds,
		},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"poll": presentPoll(out)})
}

type votePollPayload struct {
	OptionIndex int
}

func (h *Handler) votePoll(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload votePollPayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.VotePoll(
		r.Context(), authenticated.User,
		chi.URLParam(r, "sessionId"), chi.URLParam(r, "pollId"), payload.OptionIndex,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"poll": presentPoll(out)})
}

func (h *Handler) closePoll(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	out, err := h.service.ClosePoll(
		r.Context(), authenticated.User,
		chi.URLParam(r, "sessionId"), chi.URLParam(r, "pollId"),
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"poll": presentPoll(out)})
}

func (h *Handler) raisedHands(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	out, err := h.service.RaisedHands(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	ids := make([]string, 0, len(out.RaisedHands))
	rows := make([]map[string]any, 0, len(out.RaisedHands))
	for _, row := range out.RaisedHands {
		ids = append(ids, row.StudentID)
		rows = append(rows, map[string]any{
			"sessionId":   row.SessionID,
			"studentId":   row.StudentID,
			"studentName": row.StudentName,
			"raisedAt":    row.RaisedAt,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"raisedHands":  ids,
		"rows":         rows,
		"myHandRaised": out.MyHandRaised,
	})
}

func (h *Handler) raiseHand(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	out, err := h.service.RaiseHand(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"raised":    true,
		"studentId": out.StudentID,
		"raisedAt":  out.RaisedAt,
	})
}

func (h *Handler) lowerHand(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	studentID := strings.TrimSpace(chi.URLParam(r, "studentId"))
	if err := h.service.LowerHand(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"), studentID,
	); err != nil {
		writeError(w, err)
		return
	}
	if studentID == "" {
		studentID = authenticated.User.ID
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"raised":    false,
		"studentId": studentID,
	})
}

type remedialSchedulePayload struct {
	Title            string
	SkillID          string
	SkillName        string
	ScheduledAt      string
	DurationMinutes  int
	Provider         realtime.RemedialProvider
	MeetingURL       string
	TargetStudentIDs []string
}

func (h *Handler) scheduleRemedial(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload remedialSchedulePayload
	if !decodeJSON(w, r, &payload) {
		return
	}
	out, err := h.service.ScheduleRemedial(
		r.Context(), authenticated.User, chi.URLParam(r, "sessionId"),
		realtimeapp.ScheduleRemedialInput{
			Title:            payload.Title,
			SkillID:          payload.SkillID,
			SkillName:        payload.SkillName,
			ScheduledAt:      payload.ScheduledAt,
			DurationMinutes:  payload.DurationMinutes,
			Provider:         payload.Provider,
			MeetingURL:       payload.MeetingURL,
			TargetStudentIDs: payload.TargetStudentIDs,
		},
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"schedule": presentRemedialSchedule(out)})
}

func (h *Handler) remedialSchedules(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	items, err := h.service.RemedialSchedules(
		r.Context(), authenticated.User,
		strings.TrimSpace(r.URL.Query().Get("schoolId")),
		strings.TrimSpace(r.URL.Query().Get("sessionId")),
	)
	if err != nil {
		writeError(w, err)
		return
	}
	out := make([]map[string]any, 0, len(items))
	for _, item := range items {
		out = append(out, presentRemedialSchedule(item))
	}
	writeJSON(w, http.StatusOK, map[string]any{"schedules": out})
}

func (h *Handler) xapiStatements(w http.ResponseWriter, r *http.Request) {
	authenticated, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	items, err := h.service.XAPIStatements(r.Context(), authenticated.User, chi.URLParam(r, "sessionId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"statements": items})
}

func presentWhiteboard(item realtime.WhiteboardState) map[string]any {
	elements := item.Elements
	if len(elements) == 0 {
		elements = json.RawMessage(`[]`)
	}
	return map[string]any{
		"sessionId": item.SessionID,
		"theme":     item.Theme,
		"elements":  elements,
		"revision":  item.Revision,
		"updatedBy": item.UpdatedBy,
		"updatedAt": item.UpdatedAt,
	}
}

func presentPoll(item realtime.Poll) map[string]any {
	counts := item.Counts
	if counts == nil {
		counts = map[string]int{}
	}
	return map[string]any{
		"id":                 item.ID,
		"sessionId":          item.SessionID,
		"type":               item.Type,
		"prompt":             item.Prompt,
		"options":            item.Options,
		"correctOptionIndex": item.CorrectOptionIndex,
		"timeLimitSeconds":   item.TimeLimitSeconds,
		"status":             item.Status,
		"startedAt":          item.StartedAt,
		"closedAt":           item.ClosedAt,
		"counts":             counts,
		"totalVotes":         item.TotalVotes,
		"myVote":             item.MyVote,
	}
}

func presentRemedialSchedule(item realtime.RemedialSchedule) map[string]any {
	targets := item.TargetStudentIDs
	if targets == nil {
		targets = []string{}
	}
	return map[string]any{
		"id":               item.ID,
		"sourceSessionId":  item.SourceSessionID,
		"schoolId":         item.SchoolID,
		"classId":          item.ClassID,
		"subjectId":        item.SubjectID,
		"teacherId":        item.TeacherID,
		"skillId":          item.SkillID,
		"skillName":        item.SkillName,
		"title":            item.Title,
		"scheduledAt":      item.ScheduledAt,
		"durationMinutes":  item.DurationMinutes,
		"provider":         item.Provider,
		"meetingUrl":       item.MeetingURL,
		"targetStudentIds": targets,
		"status":           item.Status,
		"createdAt":        item.CreatedAt,
	}
}
