package learninghttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

type goalCoverageTestAuth struct {
	actor identity.User
	err   error
}

func (a goalCoverageTestAuth) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{User: a.actor}, a.err
}

func (goalCoverageTestAuth) VerifyCSRF(identityapp.Authenticated, string) error {
	return errors.New("read must not require CSRF")
}

type goalCoverageTestReader struct {
	studentID string
	pathID    string
	goalID    string
	version   string
	at        time.Time
	err       error
}

func (r *goalCoverageTestReader) ReadStudentGoalCoverage(_ context.Context, studentID, pathID, goalID, version string, at time.Time) (learning.GoalReadiness, error) {
	r.studentID, r.pathID, r.goalID, r.version, r.at = studentID, pathID, goalID, version, at
	if goalID == "" && version == "" {
		goalID, version = "selected-goal", "v1"
	}
	return learning.GoalReadiness{
		GoalID: goalID, GoalVersion: version, PolicyVersion: "shadow-policy", DataRevision: "snapshot",
		TotalSkills: 1, MissingSkills: []learning.GoalSkillGap{{SkillID: "internal-skill", Reason: "NOT_MEASURED"}},
	}, r.err
}

func TestGoalCoverageShadowHTTP(t *testing.T) {
	const pathID = "00000000-0000-4000-8000-000000000001"
	const goalID = "00000000-0000-4000-8000-000000000002"
	const studentID = "00000000-0000-4000-8000-000000000003"
	const valid = "/goal-coverage?pathId=" + pathID + "&goalId=" + goalID + "&version=v1"
	student := identity.User{ID: studentID, Roles: []identity.Role{identity.RoleStudent}}
	teacher := identity.User{ID: studentID, Roles: []identity.Role{identity.RoleTeacher}}

	for _, tc := range []struct {
		name        string
		target      string
		method      string
		auth        goalCoverageTestAuth
		disabled    bool
		readError   error
		status      int
		wantStorage bool
	}{
		{name: "feature off is unavailable null for student", target: "/goal-coverage?pathId=" + pathID, auth: goalCoverageTestAuth{actor: student}, disabled: true, status: 200},
		{name: "feature off anonymous", target: "/goal-coverage?pathId=" + pathID, auth: goalCoverageTestAuth{err: errors.New("session absent")}, disabled: true, status: 401},
		{name: "feature off teacher", target: "/goal-coverage?pathId=" + pathID, auth: goalCoverageTestAuth{actor: teacher}, disabled: true, status: 403},
		{name: "anonymous", target: valid, auth: goalCoverageTestAuth{err: errors.New("session absent")}, status: 401},
		{name: "teacher", target: valid, auth: goalCoverageTestAuth{actor: teacher}, status: 403},
		{name: "foreign student query rejected", target: valid + "&studentId=another", auth: goalCoverageTestAuth{actor: student}, status: 400},
		{name: "client evaluation rejected", target: valid + "&evaluatedAt=2026-12-03", auth: goalCoverageTestAuth{actor: student}, status: 400},
		{name: "invalid escape", target: valid + "%ff%GG", auth: goalCoverageTestAuth{actor: student}, status: 400},
		{name: "noncanonical ID", target: "/goal-coverage?pathId=bad&goalId=" + goalID + "&version=v1", auth: goalCoverageTestAuth{actor: student}, status: 400},
		{name: "duplicate query", target: valid + "&version=v2", auth: goalCoverageTestAuth{actor: student}, status: 400},
		{name: "blank revision", target: "/goal-coverage?pathId=" + pathID + "&goalId=" + goalID + "&version=%20", auth: goalCoverageTestAuth{actor: student}, status: 400},
		{name: "write forbidden", target: valid, method: http.MethodPost, auth: goalCoverageTestAuth{actor: student}, status: 405},
		{name: "draft or unauthorized explicit revision", target: valid, auth: goalCoverageTestAuth{actor: student}, readError: learning.ErrNotFound, status: 404, wantStorage: true},
		{name: "no published goal for path is unavailable null", target: "/goal-coverage?pathId=" + pathID, auth: goalCoverageTestAuth{actor: student}, readError: learning.ErrNotFound, status: 200, wantStorage: true},
		{name: "read storage error", target: valid, auth: goalCoverageTestAuth{actor: student}, readError: errors.New("underlying private database detail"), status: 500, wantStorage: true},
		{name: "path-selected coverage", target: "/goal-coverage?pathId=" + pathID, auth: goalCoverageTestAuth{actor: student}, status: 200, wantStorage: true},
		{name: "missing explicit version", target: "/goal-coverage?pathId=" + pathID + "&goalId=" + goalID, auth: goalCoverageTestAuth{actor: student}, status: 400},
		{name: "own coverage", target: valid, auth: goalCoverageTestAuth{actor: student}, status: 200, wantStorage: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			reader := &goalCoverageTestReader{err: tc.readError}
			var service *learningapp.GoalCoverageService
			if !tc.disabled {
				service = learningapp.NewGoalCoverageService(reader)
			}
			handler := NewMasteryWithGoalCoverage(nil, nil, service, tc.auth)
			method := tc.method
			if method == "" {
				method = http.MethodGet
			}
			req := httptest.NewRequest(method, tc.target, nil)
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if rec.Code != tc.status {
				t.Fatalf("status=%d, want %d; body=%s", rec.Code, tc.status, rec.Body.String())
			}
			if method == http.MethodGet && rec.Header().Get("Cache-Control") != "private, no-store" {
				t.Fatalf("cache control = %q", rec.Header().Get("Cache-Control"))
			}
			if tc.wantStorage {
				wantGoal, wantVersion := goalID, "v1"
				if tc.name == "path-selected coverage" || tc.name == "no published goal for path is unavailable null" {
					wantGoal, wantVersion = "", ""
				}
				if reader.studentID != studentID || reader.pathID != pathID || reader.goalID != wantGoal || reader.version != wantVersion || reader.at.IsZero() {
					t.Fatalf("unexpected storage request: %+v", reader)
				}
			} else if reader.studentID != "" {
				t.Fatalf("invalid request reached storage")
			}
			var body map[string]json.RawMessage
			if rec.Code == http.StatusOK && strings.TrimSpace(rec.Body.String()) != "null" {
				if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || string(body["goalVersion"]) != strconv.Quote("v1") || body["ready"] != nil || body["currentPathReadiness"] != nil {
					t.Fatalf("unexpected response: %s", rec.Body.String())
				}
			}
			if rec.Code == http.StatusOK && (tc.disabled || tc.readError != nil) && strings.TrimSpace(rec.Body.String()) != "null" {
				t.Fatalf("unavailable coverage must be JSON null, got: %s", rec.Body.String())
			}
			if tc.readError != nil && strings.Contains(rec.Body.String(), tc.readError.Error()) {
				t.Fatal("underlying error reached learner")
			}
		})
	}
}
