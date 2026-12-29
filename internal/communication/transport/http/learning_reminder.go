package communicationhttp

import (
	"encoding/json"
	"io"
	"math"
	"net/http"
	"time"

	communicationapp "github.com/nasef6464/almeaago/internal/communication/application"
	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type reminderPolicyRequest struct {
	Enabled          *bool   `json:"enabled"`
	Timezone         *string `json:"timezone"`
	Days             []int   `json:"days"`
	MinuteOfDay      *int    `json:"minuteOfDay"`
	QuietStartMinute *int    `json:"quietStartMinute"`
	QuietEndMinute   *int    `json:"quietEndMinute"`
	MaxPerWeek       *int    `json:"maxPerWeek"`
	ExpectedRevision *int    `json:"expectedRevision"`
}

func decodeReminderPolicy(w http.ResponseWriter, r *http.Request, requireRevision bool) (communication.LearningReminderPolicy, int, error) {
	var req reminderPolicyRequest
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10))
	d.DisallowUnknownFields()
	if d.Decode(&req) != nil || d.Decode(new(any)) != io.EOF || req.Enabled == nil || req.Timezone == nil || req.Days == nil || req.MinuteOfDay == nil || req.QuietStartMinute == nil || req.QuietEndMinute == nil || req.MaxPerWeek == nil || (requireRevision && req.ExpectedRevision == nil) {
		return communication.LearningReminderPolicy{}, 0, communicationapp.ErrInvalidInput
	}
	expected := 0
	if req.ExpectedRevision != nil {
		expected = *req.ExpectedRevision
	}
	if expected < 0 || expected > math.MaxInt32 {
		return communication.LearningReminderPolicy{}, 0, communicationapp.ErrInvalidInput
	}
	return communication.LearningReminderPolicy{Enabled: *req.Enabled, Timezone: *req.Timezone, Days: req.Days, MinuteOfDay: *req.MinuteOfDay, QuietStartMinute: *req.QuietStartMinute, QuietEndMinute: *req.QuietEndMinute, MaxPerWeek: *req.MaxPerWeek}, expected, nil
}

func (h *Handler) reminderActor(w http.ResponseWriter, r *http.Request, csrf bool) (identity.User, bool) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authn(w, r, csrf)
	if !ok {
		return identity.User{}, false
	}
	if !a.User.HasRole(identity.RoleStudent) {
		writeError(w, communicationapp.ErrForbidden)
		return identity.User{}, false
	}
	if h.learningReminder == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Learning reminder policy unavailable"})
		return identity.User{}, false
	}
	return a.User, true
}
func (h *Handler) getLearningReminderPolicy(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.reminderActor(w, r, false)
	if !ok {
		return
	}
	out, err := h.learningReminder.Get(r.Context(), actor)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"policy": out, "deliveryEnabled": false})
}
func (h *Handler) putLearningReminderPolicy(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.reminderActor(w, r, true)
	if !ok {
		return
	}
	p, expected, err := decodeReminderPolicy(w, r, true)
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.learningReminder.Save(r.Context(), actor, p, expected)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"policy": out, "deliveryEnabled": false})
}
func (h *Handler) previewLearningReminderPolicy(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.reminderActor(w, r, true)
	if !ok {
		return
	}
	p, _, err := decodeReminderPolicy(w, r, false)
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.learningReminder.Preview(actor, p, time.Now())
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"occurrences": out, "deliveryEnabled": false})
}
