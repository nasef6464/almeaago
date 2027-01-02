package application

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type repoStub struct {
	session         realtime.Session
	createRecord    realtime.CreateRecord
	pinned          []realtime.PinnedQuestion
	participant     realtime.Participant
	responses       map[int]realtime.Response
	aggregate       realtime.Aggregate
	answerCorrect   bool
	answerSelection int
	answerCalls     int
	finalizeRoster  []string
	participants    []realtime.Participant
	competition     realtime.Competition
	challenge       *realtime.CompetitionState
	joinMethod      string
	whiteboard      realtime.WhiteboardState
	poll            *realtime.Poll
	raisedHands     []realtime.HandRaise
	remedialList    []realtime.RemedialSchedule
	xapiStatements  []realtime.XAPIStatement
	parentSessions  []realtime.ParentClassroomSession
	parentLinked    bool
	reportSnapshot  []byte
}

func (r *repoStub) CreateSession(_ context.Context, record realtime.CreateRecord) (realtime.Session, error) {
	r.createRecord = record
	if r.session.ID == "" {
		r.session = realtime.Session{
			ID:            record.SchoolID + "-session",
			SchoolID:      record.SchoolID,
			ClassID:       record.ClassID,
			SubjectID:     record.SubjectID,
			TeacherID:     record.TeacherID,
			Status:        realtime.SessionDraft,
			PublishedMode: record.PublishedMode,
			PINExpiresAt:  record.PINExpiresAt,
			Revision:      1,
		}
	}
	return r.session, nil
}
func (r *repoStub) GetSession(context.Context, string) (realtime.Session, error) {
	return r.session, nil
}
func (r *repoStub) FindLiveByPINHash(context.Context, string) (realtime.Session, error) {
	return r.session, nil
}
func (r *repoStub) ListTeacherSessions(context.Context, string, string, int) ([]realtime.Session, error) {
	return []realtime.Session{r.session}, nil
}
func (r *repoStub) ListSupervisorSessions(context.Context, string, string, int) ([]realtime.Session, error) {
	return []realtime.Session{r.session}, nil
}
func (r *repoStub) ListSchoolAdminSessions(context.Context, string, string, int) ([]realtime.Session, error) {
	return []realtime.Session{r.session}, nil
}
func (r *repoStub) ListAllSessions(context.Context, string, int) ([]realtime.Session, error) {
	return []realtime.Session{r.session}, nil
}
func (r *repoStub) SessionQuestions(context.Context, string) ([]realtime.PinnedQuestion, error) {
	return r.pinned, nil
}
func (r *repoStub) QuestionByOrdinal(_ context.Context, _ string, ordinal int) (realtime.PinnedQuestion, error) {
	for _, item := range r.pinned {
		if item.Ordinal == ordinal {
			return item, nil
		}
	}
	return realtime.PinnedQuestion{}, realtime.ErrNotFound
}
func (r *repoStub) AppendBatch(context.Context, realtime.AppendBatchRecord) (realtime.Batch, error) {
	return realtime.Batch{ID: "batch-2", SessionID: r.session.ID, BatchNumber: 2}, nil
}
func (r *repoStub) StartSession(context.Context, string, string, int) (realtime.Session, error) {
	r.session.Status = realtime.SessionLive
	return r.session, nil
}
func (r *repoStub) PublishQuestion(context.Context, string, string, int) (realtime.Session, error) {
	return r.session, nil
}
func (r *repoStub) RevealQuestion(context.Context, string, string, int) (realtime.PinnedQuestion, error) {
	return r.pinned[0], nil
}
func (r *repoStub) EndBatch(context.Context, string, string, string) (realtime.Batch, error) {
	return realtime.Batch{ID: "batch-1", SessionID: r.session.ID, BatchNumber: 1}, nil
}
func (r *repoStub) JoinSession(_ context.Context, sessionID, studentID, method string) (realtime.Participant, error) {
	now := time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC)
	r.joinMethod = method
	r.participant = realtime.Participant{
		SessionID: sessionID, StudentID: studentID, JoinedAt: &now, JoinedMethod: method,
		AttendanceStatus: realtime.AttendancePresent,
	}
	return r.participant, nil
}
func (r *repoStub) Participant(context.Context, string, string) (realtime.Participant, error) {
	if r.participant.StudentID == "" {
		return realtime.Participant{}, realtime.ErrNotFound
	}
	return r.participant, nil
}
func (r *repoStub) Participants(context.Context, string) ([]realtime.Participant, error) {
	return append([]realtime.Participant(nil), r.participants...), nil
}
func (r *repoStub) SetAttendance(_ context.Context, sessionID, studentID, _ string, status realtime.AttendanceStatus) (realtime.Participant, error) {
	return realtime.Participant{SessionID: sessionID, StudentID: studentID, AttendanceStatus: status}, nil
}
func (r *repoStub) UpsertAnswer(_ context.Context, sessionID, studentID string, ordinal, selected int, correct bool) (realtime.Response, error) {
	r.answerCalls++
	r.answerCorrect = correct
	r.answerSelection = selected
	return realtime.Response{
		SessionID: sessionID, StudentID: studentID, QuestionOrdinal: ordinal,
		SelectedOptionIndex: selected, IsCorrect: correct,
	}, nil
}
func (r *repoStub) StudentResponses(context.Context, string, string) (map[int]realtime.Response, error) {
	if r.responses == nil {
		return map[int]realtime.Response{}, nil
	}
	return r.responses, nil
}
func (r *repoStub) Aggregate(context.Context, string) (realtime.Aggregate, error) {
	return r.aggregate, nil
}
func (r *repoStub) CompetitionState(context.Context, string) (*realtime.CompetitionState, error) {
	return r.challenge, nil
}
func (r *repoStub) ConfigureCompetition(_ context.Context, sessionID, _ string, duration int) (realtime.CompetitionState, error) {
	now := time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC)
	end := now.Add(time.Duration(duration) * time.Second)
	state := realtime.CompetitionState{
		SessionID: sessionID, ActiveBatchID: "batch-1", CompetitionEnabled: true,
		ChallengeDurationSeconds: &duration, TimerStartedAt: &now, TimerEndsAt: &end, ServerNow: now,
	}
	r.challenge = &state
	return state, nil
}
func (r *repoStub) EndCompetition(_ context.Context, sessionID, _ string) (realtime.CompetitionState, error) {
	if r.challenge == nil {
		return realtime.CompetitionState{}, realtime.ErrConflict
	}
	state := *r.challenge
	state.SessionID = sessionID
	state.Expired = true
	r.challenge = &state
	return state, nil
}
func (r *repoStub) Competition(context.Context, string) (realtime.Competition, error) {
	return r.competition, nil
}
func (r *repoStub) FinalizeSession(_ context.Context, sessionID, _ string, roster []string) (realtime.ReportSnapshot, error) {
	r.finalizeRoster = append([]string(nil), roster...)
	return realtime.ReportSnapshot{SessionID: sessionID, Snapshot: []byte(`{"status":"ended"}`)}, nil
}
func (r *repoStub) GetReport(context.Context, string) (realtime.ReportSnapshot, error) {
	if len(r.reportSnapshot) > 0 {
		return realtime.ReportSnapshot{SessionID: r.session.ID, Snapshot: r.reportSnapshot}, nil
	}
	return realtime.ReportSnapshot{SessionID: r.session.ID, Snapshot: []byte(`{"status":"ended"}`)}, nil
}
func (r *repoStub) GetWhiteboard(_ context.Context, sessionID string) (realtime.WhiteboardState, error) {
	if r.whiteboard.SessionID == "" {
		return realtime.WhiteboardState{SessionID: sessionID, Theme: realtime.WhiteboardMathGrid, Elements: json.RawMessage(`[]`)}, nil
	}
	return r.whiteboard, nil
}
func (r *repoStub) SaveWhiteboard(_ context.Context, sessionID, actorID string, theme realtime.WhiteboardTheme, elements json.RawMessage) (realtime.WhiteboardState, error) {
	now := time.Date(2026, 9, 27, 8, 5, 0, 0, time.UTC)
	r.whiteboard = realtime.WhiteboardState{
		SessionID: sessionID, Theme: theme, Elements: elements, Revision: r.whiteboard.Revision + 1, UpdatedBy: actorID, UpdatedAt: &now,
	}
	return r.whiteboard, nil
}
func (r *repoStub) CreatePoll(_ context.Context, record realtime.CreatePollRecord) (realtime.Poll, error) {
	now := time.Date(2026, 9, 27, 8, 5, 0, 0, time.UTC)
	p := realtime.Poll{
		ID: "poll-1", SessionID: record.SessionID, Type: record.Type, Prompt: record.Prompt,
		Options: record.Options, CorrectOptionIndex: record.CorrectOptionIndex,
		TimeLimitSeconds: record.TimeLimitSeconds, Status: realtime.PollActive, StartedAt: now,
		Counts: map[string]int{"0": 0, "1": 0},
	}
	r.poll = &p
	return p, nil
}
func (r *repoStub) GetActivePoll(context.Context, string, string) (*realtime.Poll, error) {
	if r.poll == nil {
		return nil, nil
	}
	copyPoll := *r.poll
	return &copyPoll, nil
}
func (r *repoStub) VotePoll(_ context.Context, _ string, _ string, _ string, optionIndex int) (realtime.Poll, error) {
	if r.poll == nil {
		return realtime.Poll{}, realtime.ErrNotFound
	}
	if r.poll.Counts == nil {
		r.poll.Counts = map[string]int{}
	}
	r.poll.Counts["0"]++
	r.poll.TotalVotes++
	r.poll.MyVote = &optionIndex
	return *r.poll, nil
}
func (r *repoStub) ClosePoll(context.Context, string, string, string) (realtime.Poll, error) {
	if r.poll == nil {
		return realtime.Poll{}, realtime.ErrNotFound
	}
	now := time.Date(2026, 9, 27, 8, 6, 0, 0, time.UTC)
	r.poll.Status = realtime.PollClosed
	r.poll.ClosedAt = &now
	return *r.poll, nil
}
func (r *repoStub) RaiseHand(_ context.Context, sessionID, studentID string) (realtime.HandRaise, error) {
	now := time.Date(2026, 9, 27, 8, 5, 0, 0, time.UTC)
	hr := realtime.HandRaise{SessionID: sessionID, StudentID: studentID, StudentName: "سارة", RaisedAt: now}
	r.raisedHands = []realtime.HandRaise{hr}
	return hr, nil
}
func (r *repoStub) LowerHand(_ context.Context, _ string, studentID, _ string) error {
	filtered := make([]realtime.HandRaise, 0, len(r.raisedHands))
	for _, row := range r.raisedHands {
		if row.StudentID != studentID {
			filtered = append(filtered, row)
		}
	}
	r.raisedHands = filtered
	return nil
}
func (r *repoStub) ListRaisedHands(context.Context, string) ([]realtime.HandRaise, error) {
	return append([]realtime.HandRaise(nil), r.raisedHands...), nil
}
func (r *repoStub) CreateRemedialSchedule(_ context.Context, record realtime.CreateRemedialScheduleRecord) (realtime.RemedialSchedule, error) {
	sched := realtime.RemedialSchedule{
		ID: "remedial-1", SourceSessionID: record.SourceSessionID, SchoolID: record.SchoolID, ClassID: record.ClassID,
		SubjectID: record.SubjectID, TeacherID: record.TeacherID, SkillID: record.SkillID, SkillName: record.SkillName,
		Title: record.Title, ScheduledAt: record.ScheduledAt, DurationMinutes: record.DurationMinutes,
		Provider: record.Provider, MeetingURL: record.MeetingURL, TargetStudentIDs: record.TargetStudentIDs, Status: "scheduled",
	}
	r.remedialList = append(r.remedialList, sched)
	return sched, nil
}
func (r *repoStub) ListTeacherRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error) {
	return r.remedialList, nil
}
func (r *repoStub) ListSupervisorRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error) {
	return r.remedialList, nil
}
func (r *repoStub) ListSchoolAdminRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error) {
	return r.remedialList, nil
}
func (r *repoStub) ListAllRemedialSchedules(context.Context, string, string, int) ([]realtime.RemedialSchedule, error) {
	return r.remedialList, nil
}
func (r *repoStub) SynthesizeXAPIStatements(context.Context, string) ([]realtime.XAPIStatement, error) {
	return r.xapiStatements, nil
}

type orgStub struct {
	moduleEnabled bool
	scopeOK       bool
	teacherOK     bool
	studentOK     bool
	staffOK       bool
	detailedOK    *bool
	roster        []string
}

func (o *orgStub) HasSchoolPermission(context.Context, string, string, string) (bool, error) {
	if o.detailedOK != nil {
		return *o.detailedOK, nil
	}
	return o.staffOK, nil
}
func (o *orgStub) SmartClassroomModuleEnabled(context.Context, string) (bool, error) {
	return o.moduleEnabled, nil
}
func (o *orgStub) ValidateSmartClassroomScope(context.Context, string, string, string) (bool, error) {
	return o.scopeOK, nil
}
func (o *orgStub) CanTeacherControlSmartClassroom(context.Context, string, string, string, string) (bool, error) {
	return o.teacherOK, nil
}
func (o *orgStub) CanStudentJoinSmartClassroom(context.Context, string, string, string) (bool, error) {
	return o.studentOK, nil
}
func (o *orgStub) CanStaffViewSmartClassroom(context.Context, string, string, string) (bool, error) {
	return o.staffOK, nil
}
func (o *orgStub) SmartClassroomRoster(context.Context, string, string) ([]string, error) {
	return append([]string(nil), o.roster...), nil
}

func (o *orgStub) SmartClassroomRosterWithNames(context.Context, string, string) ([]org.ClassroomRosterStudent, error) {
	out := []org.ClassroomRosterStudent{}
	for _, id := range o.roster {
		out = append(out, org.ClassroomRosterStudent{StudentID: id, Name: "اسم " + id})
	}
	return out, nil
}

type questionStub struct {
	rows []question.ClassroomQuestion
}

func (q *questionStub) List(context.Context, string, string, int, int, question.ClassroomScope) (question.ClassroomQuestionPage, error) {
	return question.ClassroomQuestionPage{Items: []question.ClassroomQuestionSummary{}, Page: 1, Limit: 30}, nil
}
func (q *questionStub) Resolve(context.Context, []string, string, question.ClassroomScope) ([]question.ClassroomQuestion, error) {
	return q.rows, nil
}
func (q *questionStub) ResolveOne(_ context.Context, questionID string, version int) (question.ClassroomQuestion, error) {
	for _, row := range q.rows {
		if row.ID == questionID && row.Version == version {
			return row, nil
		}
	}
	return question.ClassroomQuestion{}, errors.New("question missing")
}
func (q *questionStub) ResolveRefs(_ context.Context, refs []question.ReviewRef) ([]question.ClassroomQuestion, error) {
	out := make([]question.ClassroomQuestion, 0, len(refs))
	for _, ref := range refs {
		for _, row := range q.rows {
			if row.ID == ref.QuestionID && row.Version == ref.Version {
				out = append(out, row)
				break
			}
		}
	}
	return out, nil
}

type eventStub struct {
	events []realtime.StreamEvent
}

func (e *eventStub) Publish(_ context.Context, event realtime.StreamEvent) error {
	e.events = append(e.events, event)
	return nil
}

func teacher() identity.User {
	return identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}
}
func student() identity.User {
	return identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
}
func classroomQuestion() question.ClassroomQuestion {
	correct := 1
	return question.ClassroomQuestion{
		ID: "question-1", Version: 3, QuestionType: question.QuestionMCQ,
		TextContent: "2 + 2 = ?", CorrectOptionIndex: &correct, Explanation: "4",
		Options: []question.Option{{Index: 0, Text: "3"}, {Index: 1, Text: "4"}},
	}
}
func timePtr(value time.Time) *time.Time { return &value }

func liveSession() realtime.Session {
	active := 0
	return realtime.Session{
		ID: "session-1", SchoolID: "school-1", ClassID: "class-1", SubjectID: "subject-1",
		TeacherID: "teacher-1", Status: realtime.SessionLive, PublishedMode: realtime.PublishedSingle,
		ActiveBatchID: "batch-1", ActiveQuestionOrdinal: &active,
	}
}

func TestCreatePinsCanonicalQuestionsAndHashesSixDigitPIN(t *testing.T) {
	repo := &repoStub{}
	org := &orgStub{moduleEnabled: true, scopeOK: true, teacherOK: true}
	questions := &questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}}
	service := NewService(repo, org, questions, &eventStub{}, "test-secret")
	fixedNow := time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC)
	service.now = func() time.Time { return fixedNow }
	challengeDuration := 30

	out, err := service.Create(context.Background(), teacher(), CreateInput{
		SchoolID: "school-1", ClassID: "class-1", SubjectID: "subject-1",
		QuestionIDs: []string{"question-1"}, PublishedMode: realtime.PublishedSingle,
		ChallengeQuestionIDs: []string{"question-1"}, ChallengeDurationSeconds: &challengeDuration,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^[0-9]{6}$`).MatchString(out.PIN) {
		t.Fatalf("unexpected PIN %q", out.PIN)
	}
	if repo.createRecord.PINHash == out.PIN || !regexp.MustCompile(`^[0-9a-f]{64}$`).MatchString(repo.createRecord.PINHash) {
		t.Fatalf("PIN was not stored as a keyed hash: %q", repo.createRecord.PINHash)
	}
	if !repo.createRecord.PINExpiresAt.Equal(fixedNow.Add(30 * time.Minute)) {
		t.Fatalf("unexpected PIN expiry %s", repo.createRecord.PINExpiresAt)
	}
	if len(repo.createRecord.Questions) != 1 ||
		repo.createRecord.Questions[0].ID != "question-1" ||
		repo.createRecord.Questions[0].Version != 3 ||
		repo.createRecord.Questions[0].ChallengeDurationSeconds == nil ||
		*repo.createRecord.Questions[0].ChallengeDurationSeconds != 30 {
		t.Fatalf("question version was not pinned: %#v", repo.createRecord.Questions)
	}
}

func TestCreateRejectsChallengeOutsidePreparedQuestions(t *testing.T) {
	repo := &repoStub{}
	svc := NewService(repo, &orgStub{moduleEnabled: true, scopeOK: true, teacherOK: true},
		&questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}}, nil, "test-secret")
	_, err := svc.Create(context.Background(), teacher(), CreateInput{
		SchoolID: "school-1", ClassID: "class-1", SubjectID: "subject-1",
		QuestionIDs: []string{"question-1"}, ChallengeQuestionIDs: []string{"other"},
	})
	if !errors.Is(err, ErrInvalidInput) || len(repo.createRecord.Questions) > 0 {
		t.Fatalf("invalid challenge was accepted: %v", err)
	}
}

func TestCreateFailsClosedWithoutSmartClassroomModule(t *testing.T) {
	service := NewService(
		&repoStub{},
		&orgStub{moduleEnabled: false, scopeOK: true, teacherOK: true},
		&questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}},
		nil,
		"test-secret",
	)
	_, err := service.Create(context.Background(), teacher(), CreateInput{
		SchoolID: "school-1", ClassID: "class-1", SubjectID: "subject-1",
		QuestionIDs: []string{"question-1"},
	})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected contract denial, got %v", err)
	}
}

func TestStudentJoinRequiresCanonicalClassMembership(t *testing.T) {
	repo := &repoStub{session: liveSession()}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, studentOK: false},
		&questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}},
		nil,
		"test-secret",
	)
	_, _, err := service.Join(context.Background(), student(), "session-1")
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected roster denial, got %v", err)
	}
	if repo.participant.StudentID != "" {
		t.Fatal("participant was persisted despite roster denial")
	}
}

func TestQRJoinPersistsSourceMethod(t *testing.T) {
	repo := &repoStub{session: liveSession()}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, studentOK: true},
		&questionStub{},
		nil,
		"test-secret",
	)
	_, _, err := service.JoinByPIN(context.Background(), student(), "123456", "qr")
	if err != nil {
		t.Fatal(err)
	}
	if repo.joinMethod != "qr" {
		t.Fatalf("expected qr join source, got %q", repo.joinMethod)
	}
}

func TestStudentStateHidesAnswerUntilReveal(t *testing.T) {
	published := time.Date(2026, 9, 27, 8, 1, 0, 0, time.UTC)
	repo := &repoStub{
		session:     liveSession(),
		participant: realtime.Participant{SessionID: "session-1", StudentID: "student-1", JoinedAt: timePtr(time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC))},
		pinned: []realtime.PinnedQuestion{{
			Ordinal: 0, BatchID: "batch-1", QuestionID: "question-1", QuestionVersion: 3,
			PublishedAt: &published,
		}},
		responses: map[int]realtime.Response{0: {
			SessionID: "session-1", StudentID: "student-1", QuestionOrdinal: 0, SelectedOptionIndex: 0,
		}},
	}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, studentOK: true},
		&questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}},
		nil,
		"test-secret",
	)

	before, err := service.StudentState(context.Background(), student(), "session-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(before.Questions) != 1 {
		t.Fatalf("expected one published question, got %#v", before.Questions)
	}
	if before.Questions[0].CorrectOptionIndex != nil || before.Questions[0].Explanation != "" {
		t.Fatalf("answer key leaked before reveal: %#v", before.Questions[0])
	}
	if before.Questions[0].SelectedOptionIndex == nil || *before.Questions[0].SelectedOptionIndex != 0 {
		t.Fatalf("student answer was not resumed: %#v", before.Questions[0])
	}

	revealed := published.Add(time.Minute)
	repo.pinned[0].RevealedAt = &revealed
	after, err := service.StudentState(context.Background(), student(), "session-1")
	if err != nil {
		t.Fatal(err)
	}
	if after.Questions[0].CorrectOptionIndex == nil || *after.Questions[0].CorrectOptionIndex != 1 {
		t.Fatalf("answer key missing after reveal: %#v", after.Questions[0])
	}
	if after.Questions[0].Explanation != "4" {
		t.Fatalf("explanation missing after reveal: %#v", after.Questions[0])
	}
}

func TestAnswerUsesPinnedServerOwnedCorrectKey(t *testing.T) {
	repo := &repoStub{
		session:     liveSession(),
		participant: realtime.Participant{SessionID: "session-1", StudentID: "student-1", JoinedAt: timePtr(time.Now())},
		pinned: []realtime.PinnedQuestion{{
			Ordinal: 0, BatchID: "batch-1", QuestionID: "question-1", QuestionVersion: 3,
		}},
	}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, studentOK: true},
		&questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}},
		nil,
		"test-secret",
	)
	out, err := service.Answer(context.Background(), student(), "session-1", 0, 1)
	if err != nil {
		t.Fatal(err)
	}
	if repo.answerCalls != 1 || !repo.answerCorrect || repo.answerSelection != 1 || !out.IsCorrect {
		t.Fatalf("server scoring mismatch: %#v correct=%v selection=%d", out, repo.answerCorrect, repo.answerSelection)
	}
	_, err = service.Answer(context.Background(), student(), "session-1", 0, 2)
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid option denial, got %v", err)
	}
}

func TestPresentationHidesKeyUntilRevealAndKeepsAggregate(t *testing.T) {
	published := time.Date(2026, 9, 27, 8, 1, 0, 0, time.UTC)
	repo := &repoStub{
		session: liveSession(),
		pinned: []realtime.PinnedQuestion{{
			Ordinal: 0, BatchID: "batch-1", QuestionID: "question-1", QuestionVersion: 3,
			PublishedAt: &published,
		}},
		aggregate: realtime.Aggregate{SessionID: "session-1", JoinedCount: 7},
	}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, teacherOK: true},
		&questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}},
		nil,
		"test-secret",
	)
	out, err := service.Presentation(context.Background(), teacher(), "session-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(out.Questions) != 1 || out.Questions[0].CorrectOptionIndex != nil || out.Aggregate.JoinedCount != 7 {
		t.Fatalf("unsafe or incomplete projector state: %#v", out)
	}
}

func TestEndUsesCanonicalOrganizationsRoster(t *testing.T) {
	repo := &repoStub{session: liveSession()}
	service := NewService(
		repo,
		&orgStub{
			moduleEnabled: true, teacherOK: true,
			roster: []string{"student-1", "student-2"},
		},
		&questionStub{},
		nil,
		"test-secret",
	)
	_, err := service.End(context.Background(), teacher(), "session-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(repo.finalizeRoster) != 2 || repo.finalizeRoster[0] != "student-1" {
		t.Fatalf("canonical roster was not used: %#v", repo.finalizeRoster)
	}
}

func TestAttendanceComposesCanonicalRosterIncludingNonJoiners(t *testing.T) {
	joinedAt := time.Date(2026, 9, 27, 8, 1, 0, 0, time.UTC)
	repo := &repoStub{
		session: liveSession(),
		participants: []realtime.Participant{{
			SessionID: "session-1", StudentID: "student-1", JoinedAt: &joinedAt,
			JoinedMethod: "pin", AttendanceStatus: realtime.AttendancePresent,
		}},
	}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, teacherOK: true, roster: []string{"student-1", "student-2"}},
		&questionStub{}, nil, "test-secret",
	)
	out, err := service.Attendance(context.Background(), teacher(), "session-1")
	if err != nil {
		t.Fatal(err)
	}
	if out.Expected != 2 || out.Joined != 1 || out.Present != 1 || out.Absent != 1 || len(out.Rows) != 2 {
		t.Fatalf("unexpected attendance snapshot %#v", out)
	}
	if out.Rows[1].StudentID != "student-2" || out.Rows[1].AttendanceStatus != realtime.AttendanceAbsent || out.Rows[1].JoinedAt != nil {
		t.Fatalf("non-joiner was not projected as absent: %#v", out.Rows[1])
	}
}

func TestAttendanceNamesCompleteCanonicalRosterOnlyForControllingTeacher(t *testing.T) {
	ids := make([]string, 130)
	for i := range ids {
		ids[i] = fmt.Sprintf("student-%d", i+1)
	}
	o := &orgStub{moduleEnabled: true, teacherOK: true, staffOK: true, roster: ids}
	service := NewService(&repoStub{session: liveSession()}, o, &questionStub{}, nil, "test-secret")
	for _, actor := range []identity.User{teacher(), admin(), supervisor(), schoolAdmin()} {
		out, err := service.Attendance(context.Background(), actor, "session-1")
		if err != nil || len(out.Rows) != 130 || out.Absent != 130 || out.Expected != 130 {
			t.Fatalf("bad attendance %s: %v", actor.ID, err)
		}
		want := ""
		if actor.HasRole(identity.RoleTeacher) || actor.HasRole(identity.RoleAdmin) {
			want = "اسم student-121"
		}
		if row := out.Rows[120]; row.StudentID != "student-121" || row.StudentName != want {
			t.Fatalf("unexpected scoped name for %s: %#v", actor.ID, row)
		}
	}
	if _, err := service.Attendance(context.Background(), student(), "session-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("student scope %v", err)
	}
	o.teacherOK = false
	if _, err := service.Attendance(context.Background(), teacher(), "session-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("revoked teacher scope %v", err)
	}
}

func TestAttendanceOverrideRejectsStudentOutsideCanonicalRoster(t *testing.T) {
	repo := &repoStub{session: liveSession()}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, teacherOK: true, studentOK: false},
		&questionStub{}, nil, "test-secret",
	)
	_, err := service.SetAttendance(
		context.Background(), teacher(), "session-1", "student-other", realtime.AttendanceExcused,
	)
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("foreign attendance override should fail closed, got %v", err)
	}
}

func TestTimedChallengeUsesServerOwnedStateAndSafeScoringContract(t *testing.T) {
	repo := &repoStub{session: liveSession()}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, teacherOK: true},
		&questionStub{}, &eventStub{}, "test-secret",
	)
	state, err := service.ConfigureCompetition(context.Background(), teacher(), "session-1", 60)
	if err != nil {
		t.Fatal(err)
	}
	if !state.CompetitionEnabled || state.ChallengeDurationSeconds == nil || *state.ChallengeDurationSeconds != 60 {
		t.Fatalf("unexpected challenge state %#v", state)
	}
	if _, err = service.ConfigureCompetition(context.Background(), teacher(), "session-1", 9); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected bounded duration denial, got %v", err)
	}
}

func supervisor() identity.User {
	return identity.User{ID: "supervisor-1", Roles: []identity.Role{identity.RoleSupervisor}}
}

func admin() identity.User {
	return identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
}

func schoolAdmin() identity.User {
	return identity.User{ID: "school-admin-1", Roles: []identity.Role{identity.RoleSchoolAdmin}}
}

func parent() identity.User {
	return identity.User{ID: "parent-1", Roles: []identity.Role{identity.RoleParent}}
}

func TestTeacherSessionsRBACAndTenantIsolation(t *testing.T) {
	validSchoolID := "018f3a21-9999-7000-8000-000000000001"
	repo := &repoStub{session: liveSession()}

	t.Run("admin can list all sessions without or with school filter", func(t *testing.T) {
		service := NewService(repo, &orgStub{}, &questionStub{}, nil, "secret")
		res, err := service.TeacherSessions(context.Background(), admin(), "")
		if err != nil || len(res) == 0 {
			t.Fatalf("admin list all failed: %v", err)
		}
		res, err = service.TeacherSessions(context.Background(), admin(), validSchoolID)
		if err != nil || len(res) == 0 {
			t.Fatalf("admin list school failed: %v", err)
		}
	})

	t.Run("supervisor with school-level access can list sessions", func(t *testing.T) {
		service := NewService(repo, &orgStub{staffOK: true}, &questionStub{}, nil, "secret")
		res, err := service.TeacherSessions(context.Background(), supervisor(), validSchoolID)
		if err != nil || len(res) == 0 {
			t.Fatalf("supervisor list failed: %v", err)
		}
	})

	t.Run("supervisor without access to requested school is denied with ErrForbidden", func(t *testing.T) {
		service := NewService(repo, &orgStub{staffOK: false}, &questionStub{}, nil, "secret")
		_, err := service.TeacherSessions(context.Background(), supervisor(), validSchoolID)
		if !errors.Is(err, ErrForbidden) {
			t.Fatalf("expected ErrForbidden for unauthorized school, got %v", err)
		}
	})

	t.Run("supervisor without school filter queries all authorized scopes", func(t *testing.T) {
		service := NewService(repo, &orgStub{staffOK: false}, &questionStub{}, nil, "secret")
		res, err := service.TeacherSessions(context.Background(), supervisor(), "")
		if err != nil || len(res) == 0 {
			t.Fatalf("supervisor without school filter failed: %v", err)
		}
	})

	t.Run("school admin with access can list sessions", func(t *testing.T) {
		service := NewService(repo, &orgStub{staffOK: true}, &questionStub{}, nil, "secret")
		res, err := service.TeacherSessions(context.Background(), schoolAdmin(), validSchoolID)
		if err != nil || len(res) == 0 {
			t.Fatalf("school admin list failed: %v", err)
		}
	})

	t.Run("school admin without access is denied with ErrForbidden", func(t *testing.T) {
		service := NewService(repo, &orgStub{staffOK: false}, &questionStub{}, nil, "secret")
		_, err := service.TeacherSessions(context.Background(), schoolAdmin(), validSchoolID)
		if !errors.Is(err, ErrForbidden) {
			t.Fatalf("expected ErrForbidden for unauthorized school admin, got %v", err)
		}
	})

	t.Run("teacher can list sessions", func(t *testing.T) {
		service := NewService(repo, &orgStub{}, &questionStub{}, nil, "secret")
		res, err := service.TeacherSessions(context.Background(), teacher(), "")
		if err != nil || len(res) == 0 {
			t.Fatalf("teacher list failed: %v", err)
		}
	})

	t.Run("student is rejected with ErrForbidden", func(t *testing.T) {
		service := NewService(repo, &orgStub{}, &questionStub{}, nil, "secret")
		_, err := service.TeacherSessions(context.Background(), student(), "")
		if !errors.Is(err, ErrForbidden) {
			t.Fatalf("expected ErrForbidden for student, got %v", err)
		}
	})

	t.Run("parent is rejected with ErrForbidden", func(t *testing.T) {
		service := NewService(repo, &orgStub{}, &questionStub{}, nil, "secret")
		_, err := service.TeacherSessions(context.Background(), parent(), "")
		if !errors.Is(err, ErrForbidden) {
			t.Fatalf("expected ErrForbidden for parent, got %v", err)
		}
	})

	t.Run("malformed school UUID is rejected with ErrInvalidInput", func(t *testing.T) {
		service := NewService(repo, &orgStub{}, &questionStub{}, nil, "secret")
		_, err := service.TeacherSessions(context.Background(), supervisor(), "not-a-valid-uuid")
		if !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected ErrInvalidInput for invalid UUID, got %v", err)
		}
	})
}

func TestWhiteboardPollHandRaiseRemedialAndXAPI(t *testing.T) {
	joinedAt := time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC)
	repo := &repoStub{
		session:     liveSession(),
		participant: realtime.Participant{SessionID: "session-1", StudentID: "student-1", JoinedAt: &joinedAt},
	}
	events := &eventStub{}
	service := NewService(
		repo,
		&orgStub{moduleEnabled: true, teacherOK: true, studentOK: true, staffOK: true},
		&questionStub{},
		events,
		"secret",
	)

	// Whiteboard: student cannot save, invalid payloads rejected, teacher saves & emits event, joined student reads.
	if _, err := service.SaveWhiteboard(context.Background(), student(), "session-1", realtime.WhiteboardDarkChalkboard, json.RawMessage(`[]`)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected student SaveWhiteboard to fail with ErrForbidden, got %v", err)
	}
	for _, invalid := range []string{`[null]`, `[123]`, `[{}]`, `[{"id":"1","tool":""}]`, `[{"id":"1","tool":"unknown_tool"}]`} {
		if _, err := service.SaveWhiteboard(context.Background(), teacher(), "session-1", realtime.WhiteboardWhite, json.RawMessage(invalid)); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected ErrInvalidInput for whiteboard payload %s, got %v", invalid, err)
		}
	}
	wb, err := service.SaveWhiteboard(context.Background(), teacher(), "session-1", realtime.WhiteboardDarkChalkboard, json.RawMessage(`[{"id":"el-1","tool":"pen"}]`))
	if err != nil || wb.Theme != realtime.WhiteboardDarkChalkboard {
		t.Fatalf("SaveWhiteboard failed: %v %#v", err, wb)
	}
	gotWB, err := service.GetWhiteboard(context.Background(), student(), "session-1")
	if err != nil || gotWB.Theme != realtime.WhiteboardDarkChalkboard {
		t.Fatalf("student GetWhiteboard failed: %v", err)
	}

	// Poll: teacher creates with correctOptionIndex=1, student sees nil correctOptionIndex while active.
	correctIdx := 1
	poll, err := service.CreatePoll(context.Background(), teacher(), "session-1", CreatePollInput{
		Type: realtime.PollOptions2, Prompt: "هل فهمتم؟", Options: []string{"نعم", "لا"}, CorrectOptionIndex: &correctIdx, TimeLimitSeconds: 30,
	})
	if err != nil || poll.ID != "poll-1" {
		t.Fatalf("CreatePoll failed: %v", err)
	}
	studentPoll, err := service.ActivePoll(context.Background(), student(), "session-1")
	if err != nil || studentPoll == nil || studentPoll.CorrectOptionIndex != nil {
		t.Fatalf("active poll leaked answer key to student: %#v err=%v", studentPoll, err)
	}
	if _, err = service.VotePoll(context.Background(), student(), "session-1", "poll-1", 0); err != nil {
		t.Fatalf("VotePoll failed: %v", err)
	}
	if _, err = service.ClosePoll(context.Background(), teacher(), "session-1", "poll-1"); err != nil {
		t.Fatalf("ClosePoll failed: %v", err)
	}

	// Hand-raise: student raises, teacher sees & lowers, student cannot lower another student.
	if _, err = service.RaiseHand(context.Background(), student(), "session-1"); err != nil {
		t.Fatalf("RaiseHand failed: %v", err)
	}
	summary, err := service.RaisedHands(context.Background(), teacher(), "session-1")
	if err != nil || len(summary.RaisedHands) != 1 {
		t.Fatalf("teacher RaisedHands failed: %v %#v", err, summary)
	}
	if err = service.LowerHand(context.Background(), student(), "session-1", "student-2"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("student lowering another student's hand should fail: %v", err)
	}
	if err = service.LowerHand(context.Background(), teacher(), "session-1", "student-1"); err != nil {
		t.Fatalf("teacher LowerHand failed: %v", err)
	}

	// Remedial schedule: teacher creates, student rejected, non-roster student rejected, duplicate roster student deduplicated.
	validStudentID := "018f3a21-9999-7000-8000-000000000011"
	foreignStudentID := "018f3a21-9999-7000-8000-000000000099"
	service.org.(*orgStub).roster = []string{validStudentID}
	if _, err = service.ScheduleRemedial(context.Background(), student(), "session-1", ScheduleRemedialInput{
		Title: "دعم الجبر", ScheduledAt: "2026-10-01T17:00", DurationMinutes: 45, Provider: realtime.RemedialInternal,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("student ScheduleRemedial should fail: %v", err)
	}
	if _, err = service.ScheduleRemedial(context.Background(), teacher(), "session-1", ScheduleRemedialInput{
		Title: "دعم الجبر", ScheduledAt: "2026-10-01T17:00", DurationMinutes: 45, Provider: realtime.RemedialInternal,
		TargetStudentIDs: []string{foreignStudentID},
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("cross-roster targetStudentIds should fail with ErrInvalidInput, got %v", err)
	}
	sched, err := service.ScheduleRemedial(context.Background(), teacher(), "session-1", ScheduleRemedialInput{
		Title: "دعم الجبر", SkillName: "الجبر", ScheduledAt: "2026-10-01T17:00", DurationMinutes: 45, Provider: realtime.RemedialZoom, MeetingURL: "https://zoom.us/j/123",
		TargetStudentIDs: []string{validStudentID, validStudentID},
	})
	if err != nil || sched.Title != "دعم الجبر" || len(sched.TargetStudentIDs) != 1 || sched.TargetStudentIDs[0] != validStudentID {
		t.Fatalf("ScheduleRemedial failed: %v %#v", err, sched)
	}

	// xAPI: student rejected, teacher succeeds.
	if _, err = service.XAPIStatements(context.Background(), student(), "session-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("student XAPIStatements should fail: %v", err)
	}
	if _, err = service.XAPIStatements(context.Background(), teacher(), "session-1"); err != nil {
		t.Fatalf("teacher XAPIStatements failed: %v", err)
	}
}

func TestCreateAllowsClassBeforeQuestionsAreSelected(t *testing.T) {
	repo := &repoStub{}
	svc := NewService(repo, &orgStub{moduleEnabled: true, scopeOK: true, teacherOK: true},
		&questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}}, nil, "test-secret")
	out, err := svc.Create(context.Background(), teacher(), CreateInput{
		SchoolID: "school-1", ClassID: "class-1", SubjectID: "subject-1",
		PublishedMode: realtime.PublishedBatch,
	})
	if err != nil || out.PIN == "" || len(repo.createRecord.Questions) != 0 {
		t.Fatalf("attendance-first class should create a PIN without importing questions: %v %+v", err, repo.createRecord.Questions)
	}
}

func (r *repoStub) ProjectorProgress(context.Context, string) ([]realtime.ProjectorProgressRow, error) {
	return []realtime.ProjectorProgressRow{}, nil
}

func (r *repoStub) PeriodReport(context.Context, realtime.PeriodReportFilter) (realtime.PeriodReport, error) {
	return realtime.PeriodReport{}, nil
}
func (r *repoStub) ParentClassroomSessions(context.Context, string, string) ([]realtime.ParentClassroomSession, bool, error) {
	return r.parentSessions, r.parentLinked, nil
}

func TestParentClassroomSessionsRequiresLinkedChild(t *testing.T) {
	child := "018f0000-0000-7000-8000-000000000005"
	repo := &repoStub{}
	service := NewService(repo, &orgStub{}, &questionStub{}, nil, "secret")
	if _, err := service.ParentClassroomSessions(context.Background(), parent(), child); err != ErrForbidden {
		t.Fatalf("unlinked child: expected ErrForbidden, got %v", err)
	}
	if _, err := service.ParentClassroomSessions(context.Background(), teacher(), child); err != ErrForbidden {
		t.Fatalf("non-parent: expected ErrForbidden, got %v", err)
	}
	repo.parentLinked = true
	repo.parentSessions = []realtime.ParentClassroomSession{{SessionID: "s1", Answered: 5, Correct: 3}}
	rows, err := service.ParentClassroomSessions(context.Background(), parent(), child)
	if err != nil || len(rows) != 1 || rows[0].Correct != 3 {
		t.Fatalf("linked child: rows=%v err=%v", rows, err)
	}
}

func TestJoinedStudentLosesLiveAccessAfterMembershipRevocationButCanSeeEndedState(t *testing.T) {
	repo := &repoStub{session: liveSession(), participant: realtime.Participant{StudentID: "student-1", JoinedAt: timePtr(time.Now())}}
	org := &orgStub{moduleEnabled: true, studentOK: false}
	svc := NewService(repo, org, &questionStub{rows: []question.ClassroomQuestion{classroomQuestion()}}, nil, "test-secret")
	if _, err := svc.StudentState(context.Background(), student(), "session-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("revoked student could read live question: %v", err)
	}
	if _, err := svc.Answer(context.Background(), student(), "session-1", 0, 1); !errors.Is(err, ErrForbidden) {
		t.Fatalf("revoked student could answer: %v", err)
	}
	repo.session.Status = realtime.SessionEnded
	if _, ended, err := svc.Join(context.Background(), student(), "session-1"); err != nil || ended.Status != realtime.SessionEnded {
		t.Fatalf("historical participant cannot see ended state: %v", err)
	}
	if state, err := svc.StudentState(context.Background(), student(), "session-1"); err != nil || state.Status != realtime.SessionEnded || len(state.Questions) != 0 {
		t.Fatalf("ended state: %#v %v", state, err)
	}
}

func (r *repoStub) StaffSessionHistory(context.Context, realtime.SessionHistoryFilter) (realtime.SessionHistoryPage, error) {
	return realtime.SessionHistoryPage{}, nil
}
