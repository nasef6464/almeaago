package realtimehttp

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type stubAuth struct{}

func (stubAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	switch token {
	case "teacher-token":
		return identityapp.Authenticated{User: identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}}, nil
	case "student-token":
		return identityapp.Authenticated{User: identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}}, nil
	default:
		return identityapp.Authenticated{}, identityapp.ErrUnauthenticated
	}
}

func (stubAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "valid-csrf" {
		return identityapp.ErrCSRF
	}
	return nil
}

type httpRepoStub struct {
	session       realtime.Session
	pinned        []realtime.PinnedQuestion
	joinedAt      *time.Time
	whiteboard    realtime.WhiteboardState
	poll          *realtime.Poll
	hands         []realtime.HandRaise
	schedules     []realtime.RemedialSchedule
	xapi          []realtime.XAPIStatement
	historyFilter realtime.SessionHistoryFilter
}

func (r *httpRepoStub) CreateSession(context.Context, realtime.CreateRecord) (realtime.Session, error) {
	return r.session, nil
}
func (r *httpRepoStub) GetSession(context.Context, string) (realtime.Session, error) {
	return r.session, nil
}
func (r *httpRepoStub) FindLiveByPINHash(context.Context, string) (realtime.Session, error) {
	return r.session, nil
}
func (r *httpRepoStub) ListTeacherSessions(context.Context, string, string, int) ([]realtime.Session, error) {
	return []realtime.Session{r.session}, nil
}
func (r *httpRepoStub) ListSupervisorSessions(context.Context, string, string, int) ([]realtime.Session, error) {
	return []realtime.Session{r.session}, nil
}
func (r *httpRepoStub) ListSchoolAdminSessions(context.Context, string, string, int) ([]realtime.Session, error) {
	return []realtime.Session{r.session}, nil
}
func (r *httpRepoStub) ListAllSessions(context.Context, string, int) ([]realtime.Session, error) {
	return []realtime.Session{r.session}, nil
}
func (r *httpRepoStub) SessionQuestions(context.Context, string) ([]realtime.PinnedQuestion, error) {
	return r.pinned, nil
}
func (r *httpRepoStub) QuestionByOrdinal(context.Context, string, int) (realtime.PinnedQuestion, error) {
	return r.pinned[0], nil
}
func (r *httpRepoStub) AppendBatch(context.Context, realtime.AppendBatchRecord) (realtime.Batch, error) {
	return realtime.Batch{ID: "batch-1"}, nil
}
func (r *httpRepoStub) StartSession(context.Context, string, string, int) (realtime.Session, error) {
	return r.session, nil
}
func (r *httpRepoStub) PublishQuestion(context.Context, string, string, int) (realtime.Session, error) {
	return r.session, nil
}
func (r *httpRepoStub) RevealQuestion(context.Context, string, string, int) (realtime.PinnedQuestion, error) {
	return r.pinned[0], nil
}
func (r *httpRepoStub) EndBatch(context.Context, string, string, string) (realtime.Batch, error) {
	return realtime.Batch{ID: "batch-1"}, nil
}
func (r *httpRepoStub) JoinSession(context.Context, string, string, string) (realtime.Participant, error) {
	return realtime.Participant{SessionID: r.session.ID, StudentID: "student-1", JoinedAt: r.joinedAt}, nil
}
func (r *httpRepoStub) Participant(context.Context, string, string) (realtime.Participant, error) {
	return realtime.Participant{SessionID: r.session.ID, StudentID: "student-1", JoinedAt: r.joinedAt}, nil
}
func (r *httpRepoStub) Participants(context.Context, string) ([]realtime.Participant, error) {
	return nil, nil
}
func (r *httpRepoStub) SetAttendance(context.Context, string, string, string, realtime.AttendanceStatus) (realtime.Participant, error) {
	return realtime.Participant{}, nil
}
func (r *httpRepoStub) UpsertAnswer(context.Context, string, string, int, int, bool) (realtime.Response, error) {
	return realtime.Response{}, nil
}
func (r *httpRepoStub) StudentResponses(context.Context, string, string) (map[int]realtime.Response, error) {
	return map[int]realtime.Response{}, nil
}
func (r *httpRepoStub) Aggregate(context.Context, string) (realtime.Aggregate, error) {
	return realtime.Aggregate{SessionID: r.session.ID}, nil
}
func (r *httpRepoStub) CompetitionState(context.Context, string) (*realtime.CompetitionState, error) {
	return nil, nil
}
func (r *httpRepoStub) ConfigureCompetition(context.Context, string, string, int) (realtime.CompetitionState, error) {
	return realtime.CompetitionState{}, nil
}
func (r *httpRepoStub) EndCompetition(context.Context, string, string) (realtime.CompetitionState, error) {
	return realtime.CompetitionState{}, nil
}
func (r *httpRepoStub) Competition(context.Context, string) (realtime.Competition, error) {
	return realtime.Competition{}, nil
}
func (r *httpRepoStub) FinalizeSession(context.Context, string, string, []string) (realtime.ReportSnapshot, error) {
	return realtime.ReportSnapshot{}, nil
}
func (r *httpRepoStub) GetReport(context.Context, string) (realtime.ReportSnapshot, error) {
	return realtime.ReportSnapshot{}, nil
}
func (r *httpRepoStub) GetWhiteboard(_ context.Context, sessionID string) (realtime.WhiteboardState, error) {
	if r.whiteboard.SessionID == "" {
		return realtime.WhiteboardState{SessionID: sessionID, Theme: realtime.WhiteboardMathGrid, Elements: json.RawMessage(`[]`)}, nil
	}
	return r.whiteboard, nil
}
func (r *httpRepoStub) SaveWhiteboard(_ context.Context, sessionID, actorID string, theme realtime.WhiteboardTheme, elements json.RawMessage) (realtime.WhiteboardState, error) {
	now := time.Now().UTC()
	r.whiteboard = realtime.WhiteboardState{SessionID: sessionID, Theme: theme, Elements: elements, Revision: 1, UpdatedBy: actorID, UpdatedAt: &now}
	return r.whiteboard, nil
}
func (r *httpRepoStub) CreatePoll(_ context.Context, rec realtime.CreatePollRecord) (realtime.Poll, error) {
	p := realtime.Poll{
		ID: "poll-1", SessionID: rec.SessionID, Type: rec.Type, Prompt: rec.Prompt,
		Options: rec.Options, CorrectOptionIndex: rec.CorrectOptionIndex,
		TimeLimitSeconds: rec.TimeLimitSeconds, Status: realtime.PollActive, StartedAt: time.Now().UTC(),
		Counts: map[string]int{"0": 0, "1": 0},
	}
	r.poll = &p
	return p, nil
}
func (r *httpRepoStub) GetActivePoll(context.Context, string, string) (*realtime.Poll, error) {
	if r.poll == nil {
		return nil, nil
	}
	cp := *r.poll
	return &cp, nil
}
func (r *httpRepoStub) VotePoll(_ context.Context, _ string, _ string, _ string, opt int) (realtime.Poll, error) {
	r.poll.Counts["0"]++
	r.poll.TotalVotes++
	r.poll.MyVote = &opt
	return *r.poll, nil
}
func (r *httpRepoStub) ClosePoll(context.Context, string, string, string) (realtime.Poll, error) {
	now := time.Now().UTC()
	r.poll.Status = realtime.PollClosed
	r.poll.ClosedAt = &now
	return *r.poll, nil
}
func (r *httpRepoStub) RaiseHand(_ context.Context, sid, stid string) (realtime.HandRaise, error) {
	hr := realtime.HandRaise{SessionID: sid, StudentID: stid, StudentName: "سارة", RaisedAt: time.Now().UTC()}
	r.hands = []realtime.HandRaise{hr}
	return hr, nil
}
func (r *httpRepoStub) LowerHand(context.Context, string, string, string) error {
	r.hands = nil
	return nil
}
func (r *httpRepoStub) ListRaisedHands(context.Context, string) ([]realtime.HandRaise, error) {
	return r.hands, nil
}
func (r *httpRepoStub) CreateRemedialSchedule(_ context.Context, rec realtime.CreateRemedialScheduleRecord) (realtime.RemedialSchedule, error) {
	s := realtime.RemedialSchedule{
		ID: "rem-1", SourceSessionID: rec.SourceSessionID, SchoolID: rec.SchoolID, ClassID: rec.ClassID,
		SubjectID: rec.SubjectID, TeacherID: rec.TeacherID, Title: rec.Title,
		ScheduledAt: rec.ScheduledAt, DurationMinutes: rec.DurationMinutes, Provider: rec.Provider,
		Status: "scheduled", CreatedAt: time.Now().UTC(),
	}
	r.schedules = append(r.schedules, s)
	return s, nil
}
func (r *httpRepoStub) ListTeacherRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error) {
	return r.schedules, nil
}
func (r *httpRepoStub) ListSupervisorRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error) {
	return r.schedules, nil
}
func (r *httpRepoStub) ListSchoolAdminRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error) {
	return r.schedules, nil
}
func (r *httpRepoStub) ListAllRemedialSchedules(context.Context, string, string, int) ([]realtime.RemedialSchedule, error) {
	return r.schedules, nil
}
func (r *httpRepoStub) SynthesizeXAPIStatements(context.Context, string) ([]realtime.XAPIStatement, error) {
	return r.xapi, nil
}

type httpOrgStub struct{}

func (httpOrgStub) HasSchoolPermission(context.Context, string, string, string) (bool, error) {
	return true, nil
}
func (httpOrgStub) SmartClassroomModuleEnabled(context.Context, string) (bool, error) {
	return true, nil
}
func (httpOrgStub) ValidateSmartClassroomScope(context.Context, string, string, string) (bool, error) {
	return true, nil
}
func (httpOrgStub) CanTeacherControlSmartClassroom(context.Context, string, string, string, string) (bool, error) {
	return true, nil
}
func (httpOrgStub) CanStudentJoinSmartClassroom(context.Context, string, string, string) (bool, error) {
	return true, nil
}
func (httpOrgStub) CanStaffViewSmartClassroom(context.Context, string, string, string) (bool, error) {
	return true, nil
}
func (httpOrgStub) SmartClassroomRoster(context.Context, string, string) ([]string, error) {
	return []string{"student-1"}, nil
}

func (httpOrgStub) SmartClassroomRosterWithNames(context.Context, string, string) ([]org.ClassroomRosterStudent, error) {
	return []org.ClassroomRosterStudent{{StudentID: "student-1", Name: "طالب اختبار"}}, nil
}

type httpQuestionStub struct {
	rows []question.ClassroomQuestion
}

func (q httpQuestionStub) List(context.Context, string, string, int, int, question.ClassroomScope) (question.ClassroomQuestionPage, error) {
	return question.ClassroomQuestionPage{}, nil
}
func (q httpQuestionStub) Resolve(context.Context, []string, string, question.ClassroomScope) ([]question.ClassroomQuestion, error) {
	return q.rows, nil
}
func (q httpQuestionStub) ResolveOne(context.Context, string, int) (question.ClassroomQuestion, error) {
	return q.rows[0], nil
}
func (q httpQuestionStub) ResolveRefs(context.Context, []question.ReviewRef) ([]question.ClassroomQuestion, error) {
	return q.rows, nil
}

func doReq(h http.Handler, method, path, cookieToken, csrf string, body any) *httptest.ResponseRecorder {
	var raw []byte
	if body != nil {
		raw, _ = json.Marshal(body)
	}
	req := httptest.NewRequest(method, path, bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	if cookieToken != "" {
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: cookieToken})
	}
	if csrf != "" {
		req.Header.Set("X-CSRF-Token", csrf)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestSafeStreamEventFiltering(t *testing.T) {
	studentUser := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	teacherUser := identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}

	for _, allowed := range []string{"whiteboard.updated", "poll.opened", "poll.updated", "poll.closed", "question.published"} {
		if _, ok := safeStreamEvent(studentUser, realtime.StreamEvent{Type: allowed}); !ok {
			t.Fatalf("expected student to receive %s", allowed)
		}
	}
	if _, ok := safeStreamEvent(studentUser, realtime.StreamEvent{Type: "hand.raised", Data: map[string]any{"studentId": "student-2"}}); ok {
		t.Fatal("student must not receive hand.raised")
	}
	if _, ok := safeStreamEvent(studentUser, realtime.StreamEvent{Type: "hand.lowered", Data: map[string]any{"studentId": "student-2"}}); ok {
		t.Fatal("student must not receive another student's hand.lowered")
	}
	if _, ok := safeStreamEvent(studentUser, realtime.StreamEvent{Type: "hand.lowered", Data: map[string]any{"studentId": "student-1"}}); !ok {
		t.Fatal("student must receive own hand.lowered")
	}
	if _, ok := safeStreamEvent(teacherUser, realtime.StreamEvent{Type: "hand.raised", Data: map[string]any{"studentId": "student-2"}}); !ok {
		t.Fatal("teacher must receive hand.raised")
	}
}

func TestHTTPHandlersCSRF_RBAC_AndExplanationReveal(t *testing.T) {
	now := time.Now().UTC()
	ordinal0 := 0
	correct := 1
	repo := &httpRepoStub{
		joinedAt: &now,
		session: realtime.Session{
			ID: "session-1", SchoolID: "school-1", ClassID: "class-1", SubjectID: "subject-1",
			TeacherID: "teacher-1", Status: realtime.SessionLive, PublishedMode: realtime.PublishedSingle,
			ActiveBatchID: "batch-1", ActiveQuestionOrdinal: &ordinal0,
		},
		pinned: []realtime.PinnedQuestion{{
			Ordinal: 0, BatchID: "batch-1", QuestionID: "q-1", QuestionVersion: 1, PublishedAt: &now, RevealedAt: &now,
		}},
		xapi: []realtime.XAPIStatement{{ID: "stmt-1", Timestamp: now}},
	}
	svc := realtimeapp.NewService(repo, httpOrgStub{}, httpQuestionStub{rows: []question.ClassroomQuestion{{
		ID: "q-1", Version: 1, TextContent: "2+2?", Passage: "فهم النص: 2+2", Explanation: "لأن 2+2=4", CorrectOptionIndex: &correct,
		LearnerPresentation: &question.LearnerPresentation{OptionLabelStyle: "arabic", MathDirection: "rtl"},
		Options:             []question.Option{{Index: 0, Text: "3"}, {Index: 1, Text: "4"}},
	}}}, nil, "secret")
	h := New(svc, stubAuth{}, nil, "http://127.0.0.1:5176")

	// Unauthenticated -> 401
	if rec := doReq(h, http.MethodGet, "/sessions/session-1/whiteboard", "", "", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
	// Saved full reports, including authorization errors, must never be cached.
	if rec := doReq(h, http.MethodGet, "/sessions/session-1/report", "student-token", "", nil); rec.Code != http.StatusForbidden || rec.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("private report denial status=%d headers=%v", rec.Code, rec.Header())
	}
	if rec := doReq(h, http.MethodGet, "/sessions/session-1/report", "teacher-token", "", nil); rec.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("private report header missing: %d", rec.Code)
	}
	// Missing CSRF on PUT whiteboard -> 403
	if rec := doReq(h, http.MethodPut, "/sessions/session-1/whiteboard", "teacher-token", "", map[string]any{"theme": "white", "elements": []any{}}); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 without CSRF, got %d", rec.Code)
	}
	// Student PUT whiteboard -> 403
	if rec := doReq(h, http.MethodPut, "/sessions/session-1/whiteboard", "student-token", "valid-csrf", map[string]any{"theme": "white", "elements": []any{}}); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for student whiteboard write, got %d", rec.Code)
	}
	// Teacher PUT whiteboard with null elements -> 400
	if rec := doReq(h, http.MethodPut, "/sessions/session-1/whiteboard", "teacher-token", "valid-csrf", map[string]any{"theme": "white", "elements": nil}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for null whiteboard elements, got %d body=%s", rec.Code, rec.Body.String())
	}
	// Unknown JSON field -> 400
	if rec := doReq(h, http.MethodPut, "/sessions/session-1/whiteboard", "teacher-token", "valid-csrf", map[string]any{"theme": "white", "elements": []any{}, "extra": true}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for unknown field, got %d body=%s", rec.Code, rec.Body.String())
	}
	// Trailing JSON document -> 400
	{
		req := httptest.NewRequest(http.MethodPut, "/sessions/session-1/whiteboard", bytes.NewBufferString(`{"theme":"white","elements":[]}{"extra":1}`))
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "teacher-token"})
		req.Header.Set("X-CSRF-Token", "valid-csrf")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for trailing JSON document, got %d", rec.Code)
		}
	}
	// Teacher PUT whiteboard with [null] or invalid tool element -> 400
	if rec := doReq(h, http.MethodPut, "/sessions/session-1/whiteboard", "teacher-token", "valid-csrf", map[string]any{"theme": "white", "elements": []any{nil}}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for [null] whiteboard element, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPut, "/sessions/session-1/whiteboard", "teacher-token", "valid-csrf", map[string]any{"theme": "white", "elements": []any{map[string]any{"id": "1"}}}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for whiteboard element missing tool, got %d body=%s", rec.Code, rec.Body.String())
	}
	// Teacher PUT whiteboard -> 200
	if rec := doReq(h, http.MethodPut, "/sessions/session-1/whiteboard", "teacher-token", "valid-csrf", map[string]any{"theme": "dark_chalkboard", "elements": []any{map[string]any{"id": "1", "tool": "pen"}}}); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for teacher whiteboard write, got %d body=%s", rec.Code, rec.Body.String())
	}
	// Student GET studentState includes explanation when revealed == true
	rec := doReq(h, http.MethodGet, "/sessions/session-1/current", "student-token", "", nil)
	if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte("لأن 2+2=4")) {
		t.Fatalf("expected revealed explanation in studentState, got %d body=%s", rec.Code, rec.Body.String())
	}
	if !bytes.Contains(rec.Body.Bytes(), []byte(`"passage":"فهم النص: 2+2"`)) ||
		!bytes.Contains(rec.Body.Bytes(), []byte(`"learnerPresentation":{"optionLabelStyle":"arabic","mathDirection":"rtl"}`)) {
		t.Fatalf("expected passage and learnerPresentation in studentState, got %s", rec.Body.String())
	}
	// Student hand raise -> 200, student GET hides other hands, teacher GET lists rows, student DELETE lowers own hand -> 200
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/hand-raise", "student-token", "valid-csrf", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 raiseHand, got %d", rec.Code)
	}
	if rec := doReq(h, http.MethodGet, "/sessions/session-1/hand-raise", "student-token", "", nil); rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(`"myHandRaised":true`)) {
		t.Fatalf("expected myHandRaised=true for student, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodGet, "/sessions/session-1/hand-raise", "teacher-token", "", nil); rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(`"studentName":"سارة"`)) {
		t.Fatalf("expected studentName for teacher hand-raise list, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodDelete, "/sessions/session-1/hand-raise", "student-token", "valid-csrf", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 self lowerHand, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/hand-raise/student-1/lower", "teacher-token", "valid-csrf", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 lowerHand, got %d", rec.Code)
	}
	// Poll lifecycle: student active poll strips correctOptionIndex
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/polls", "teacher-token", "valid-csrf", map[string]any{
		"type": "options_2", "prompt": "سؤال سريع", "options": []string{"أ", "ب"}, "correctOptionIndex": 1, "timeLimitSeconds": 30,
	}); rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 createPoll, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodGet, "/sessions/session-1/polls/active", "student-token", "", nil); rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(`"correctOptionIndex":null`)) {
		t.Fatalf("expected null correctOptionIndex for active poll student view, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/polls/poll-1/vote", "student-token", "valid-csrf", map[string]any{"optionIndex": 0}); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 votePoll, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/polls/poll-1/close", "teacher-token", "valid-csrf", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 closePoll, got %d body=%s", rec.Code, rec.Body.String())
	}
	// Remedial schedule RBAC/CSRF/validation & xAPI
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/remedial-schedule", "teacher-token", "", map[string]any{
		"title": "دعم الكسور", "scheduledAt": "2026-10-05T17:00", "durationMinutes": 45, "provider": "internal",
	}); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 scheduleRemedial without CSRF, got %d", rec.Code)
	}
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/remedial-schedule", "student-token", "valid-csrf", map[string]any{
		"title": "دعم الكسور", "scheduledAt": "2026-10-05T17:00", "durationMinutes": 45, "provider": "internal",
	}); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 student scheduleRemedial, got %d", rec.Code)
	}
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/remedial-schedule", "teacher-token", "valid-csrf", map[string]any{
		"title": "دعم الكسور", "scheduledAt": "2026-10-05T17:00", "durationMinutes": 45, "provider": "invalid",
	}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 invalid provider scheduleRemedial, got %d", rec.Code)
	}
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/remedial-schedule", "teacher-token", "valid-csrf", map[string]any{
		"title": "دعم الكسور", "scheduledAt": "2026-10-05T17:00", "durationMinutes": 45, "provider": "internal",
		"targetStudentIds": []string{"018f3a21-9999-7000-8000-000000000099"},
	}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 non-roster targetStudentIds scheduleRemedial, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/session-1/remedial-schedule", "teacher-token", "valid-csrf", map[string]any{
		"title": "دعم الكسور", "scheduledAt": "2026-10-05T17:00", "durationMinutes": 45, "provider": "internal",
	}); rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 scheduleRemedial, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodGet, "/remedial-schedules", "student-token", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 student remedialSchedules, got %d", rec.Code)
	}
	if rec := doReq(h, http.MethodGet, "/remedial-schedules", "teacher-token", "", nil); rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte("دعم الكسور")) {
		t.Fatalf("expected 200 teacher remedialSchedules, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodGet, "/sessions/session-1/xapi", "student-token", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 student xAPI, got %d", rec.Code)
	}
	if rec := doReq(h, http.MethodGet, "/sessions/session-1/xapi", "teacher-token", "", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 teacher xAPI, got %d", rec.Code)
	}
}

func (r *httpRepoStub) ProjectorProgress(context.Context, string) ([]realtime.ProjectorProgressRow, error) {
	return []realtime.ProjectorProgressRow{}, nil
}

func (r *httpRepoStub) PeriodReport(context.Context, realtime.PeriodReportFilter) (realtime.PeriodReport, error) {
	return realtime.PeriodReport{}, nil
}
func (r *httpRepoStub) ParentClassroomSessions(context.Context, string, string) ([]realtime.ParentClassroomSession, bool, error) {
	return nil, false, nil
}

func (r *httpRepoStub) StaffSessionHistory(_ context.Context, filter realtime.SessionHistoryFilter) (realtime.SessionHistoryPage, error) {
	r.historyFilter = filter
	return realtime.SessionHistoryPage{Page: filter.Page, Sessions: []realtime.Session{}}, nil
}

func TestSavedClassroomHistoryQuery(t *testing.T) {
	repo := &httpRepoStub{}
	h := New(realtimeapp.NewService(repo, httpOrgStub{}, httpQuestionStub{}, nil, "secret"), stubAuth{}, nil, "http://127.0.0.1:5176")
	base := "/teacher/sessions?schoolId=00000000-0000-4000-8000-000000000001"
	for _, suffix := range []string{"&evidenceOnly=true", "&history=true&evidenceOnly=", "&history=true&evidenceOnly=yes", "&history=true&evidenceOnly=true&evidenceOnly=false", "&history=true&reportDays=30&evidenceOnly=true", "&history=true&history=false&evidenceOnly=true"} {
		if rec := doReq(h, http.MethodGet, base+suffix, "teacher-token", "", nil); rec.Code != http.StatusBadRequest {
			t.Fatalf("invalid filter %s: %d", suffix, rec.Code)
		}
	}
	if rec := doReq(h, http.MethodGet, base+"&history=true&evidenceOnly=true&page=2", "teacher-token", "", nil); rec.Code != http.StatusOK || !repo.historyFilter.EvidenceOnly || repo.historyFilter.Page != 2 || repo.historyFilter.ActorID != "teacher-1" || rec.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("scoped filter status=%d filter=%+v headers=%v", rec.Code, repo.historyFilter, rec.Header())
	}
	if rec := doReq(h, http.MethodGet, base+"&history=true", "teacher-token", "", nil); rec.Code != http.StatusOK || repo.historyFilter.EvidenceOnly {
		t.Fatalf("default history changed: %d", rec.Code)
	}
	if rec := doReq(h, http.MethodGet, base+"&history=true&evidenceOnly=true", "student-token", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("student status=%d", rec.Code)
	}
}

func TestAttendancePresenterNamesOnlyWhenSupplied(t *testing.T) {
	snapshot := realtime.AttendanceSnapshot{Rows: []realtime.AttendanceRow{
		{StudentID: "first", StudentName: "طالب اختبار", AttendanceStatus: realtime.AttendanceAbsent},
		{StudentID: "second", AttendanceStatus: realtime.AttendanceAbsent},
	}}
	rows := presentAttendance(snapshot)["rows"].([]map[string]any)
	if rows[0]["studentName"] != "طالب اختبار" {
		t.Fatal("named row missing")
	}
	if _, ok := rows[1]["studentName"]; ok {
		t.Fatal("name appeared for ID-only row")
	}
	if _, ok := rows[0]["email"]; ok {
		t.Fatal("unexpected contact detail")
	}
}
