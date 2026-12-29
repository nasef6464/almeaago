package communicationhttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	communicationapp "github.com/nasef6464/almeaago/internal/communication/application"
	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type reminderAuthStub struct{}

func (reminderAuthStub) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	switch token {
	case "student":
		return identityapp.Authenticated{User: identity.User{ID: "student", Roles: []identity.Role{identity.RoleStudent}}}, nil
	case "parent":
		return identityapp.Authenticated{User: identity.User{ID: "parent", Roles: []identity.Role{identity.RoleParent}}}, nil
	}
	return identityapp.Authenticated{}, errors.New("missing session")
}
func (reminderAuthStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "valid" {
		return errors.New("invalid csrf")
	}
	return nil
}

type reminderStoreStub struct {
	reads, writes int
	userID        string
}

func (s *reminderStoreStub) GetLearningReminderPolicy(_ context.Context, user string) (communication.LearningReminderPolicy, error) {
	s.reads++
	s.userID = user
	return communication.DefaultLearningReminderPolicy(), nil
}
func (s *reminderStoreStub) SaveLearningReminderPolicy(_ context.Context, user string, p communication.LearningReminderPolicy, _ int) (communication.LearningReminderPolicy, error) {
	s.writes++
	s.userID = user
	p.Revision = 1
	return p, nil
}
func TestLearningReminderPolicyHTTP(t *testing.T) {
	store := &reminderStoreStub{}
	handler := NewWithRealtime(nil, reminderAuthStub{}, nil, communicationapp.NewLearningReminderService(store))
	endpoint := "/me/learning-reminder-policy"
	const body = `{"enabled":true,"timezone":"Asia/Riyadh","days":[1,3],"minuteOfDay":1020,"quietStartMinute":1320,"quietEndMinute":480,"maxPerWeek":2,"expectedRevision":0}`
	request := func(method, path, token, csrf, data string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(data))
		r.Header.Set("Authorization", "Bearer "+token)
		r.Header.Set("X-CSRF-Token", csrf)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: status %d want %d: %s", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	request(http.MethodGet, endpoint, "", "", "", 401)
	request(http.MethodGet, endpoint, "parent", "", "", 403)
	w := request(http.MethodGet, endpoint, "student", "", "", 200)
	if !strings.Contains(w.Body.String(), `"enabled":false`) || !strings.Contains(w.Body.String(), `"deliveryEnabled":false`) || w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatal(w.Body.String())
	}
	request(http.MethodPut, endpoint, "student", "", body, 403)
	request(http.MethodPut, endpoint, "parent", "valid", body, 403)
	request(http.MethodPut, endpoint, "student", "valid", strings.Replace(body, `"enabled":true,`, "", 1), 400)
	request(http.MethodPut, endpoint, "student", "valid", body[:len(body)-1]+`,"userId":"other"}`, 400)
	request(http.MethodPut, endpoint, "student", "valid", body+" {}", 400)
	request(http.MethodPut, endpoint, "student", "valid", strings.Replace(body, `"expectedRevision":0`, `"expectedRevision":2147483648`, 1), 400)
	request(http.MethodPost, endpoint+"/preview", "student", "", body, 403)
	w = request(http.MethodPost, endpoint+"/preview", "student", "valid", body, 200)
	if !strings.Contains(w.Body.String(), `"occurrences":[`) || store.writes != 0 || store.reads != 1 {
		t.Fatal("preview must not read or write policy")
	}
	request(http.MethodPut, endpoint, "student", "valid", body, 200)
	if store.writes != 1 || store.userID != "student" {
		t.Fatal("wrong policy ownership")
	}
}
