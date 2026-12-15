package application

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"net/url"
	"regexp"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

var (
	ErrForbidden    = errors.New("classroom operation forbidden")
	ErrInvalidInput = realtime.ErrInvalidInput
	ErrUnavailable  = errors.New("classroom service unavailable")
	ErrNotFound     = realtime.ErrNotFound
	ErrConflict     = realtime.ErrConflict

	sessionSchoolUUIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

type Repository interface {
	CreateSession(context.Context, realtime.CreateRecord) (realtime.Session, error)
	GetSession(context.Context, string) (realtime.Session, error)
	FindLiveByPINHash(context.Context, string) (realtime.Session, error)
	ListTeacherSessions(context.Context, string, string, int) ([]realtime.Session, error)
	ListSupervisorSessions(context.Context, string, string, int) ([]realtime.Session, error)
	ListSchoolAdminSessions(context.Context, string, string, int) ([]realtime.Session, error)
	ListAllSessions(context.Context, string, int) ([]realtime.Session, error)
	SessionQuestions(context.Context, string) ([]realtime.PinnedQuestion, error)
	QuestionByOrdinal(context.Context, string, int) (realtime.PinnedQuestion, error)
	AppendBatch(context.Context, realtime.AppendBatchRecord) (realtime.Batch, error)
	StartSession(context.Context, string, string, int) (realtime.Session, error)
	PublishQuestion(context.Context, string, string, int) (realtime.Session, error)
	RevealQuestion(context.Context, string, string, int) (realtime.PinnedQuestion, error)
	EndBatch(context.Context, string, string, string) (realtime.Batch, error)
	JoinSession(context.Context, string, string, string) (realtime.Participant, error)
	Participant(context.Context, string, string) (realtime.Participant, error)
	Participants(context.Context, string) ([]realtime.Participant, error)
	SetAttendance(context.Context, string, string, string, realtime.AttendanceStatus) (realtime.Participant, error)
	UpsertAnswer(context.Context, string, string, int, int, bool) (realtime.Response, error)
	StudentResponses(context.Context, string, string) (map[int]realtime.Response, error)
	Aggregate(context.Context, string) (realtime.Aggregate, error)
	CompetitionState(context.Context, string) (*realtime.CompetitionState, error)
	ConfigureCompetition(context.Context, string, string, int) (realtime.CompetitionState, error)
	EndCompetition(context.Context, string, string) (realtime.CompetitionState, error)
	Competition(context.Context, string) (realtime.Competition, error)
	FinalizeSession(context.Context, string, string, []string) (realtime.ReportSnapshot, error)
	GetReport(context.Context, string) (realtime.ReportSnapshot, error)
	GetWhiteboard(context.Context, string) (realtime.WhiteboardState, error)
	SaveWhiteboard(context.Context, string, string, realtime.WhiteboardTheme, json.RawMessage) (realtime.WhiteboardState, error)
	CreatePoll(context.Context, realtime.CreatePollRecord) (realtime.Poll, error)
	GetActivePoll(context.Context, string, string) (*realtime.Poll, error)
	VotePoll(context.Context, string, string, string, int) (realtime.Poll, error)
	ClosePoll(context.Context, string, string, string) (realtime.Poll, error)
	RaiseHand(context.Context, string, string) (realtime.HandRaise, error)
	LowerHand(context.Context, string, string, string) error
	ListRaisedHands(context.Context, string) ([]realtime.HandRaise, error)
	CreateRemedialSchedule(context.Context, realtime.CreateRemedialScheduleRecord) (realtime.RemedialSchedule, error)
	ListTeacherRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error)
	ListSupervisorRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error)
	ListSchoolAdminRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error)
	ListAllRemedialSchedules(context.Context, string, string, int) ([]realtime.RemedialSchedule, error)
	SynthesizeXAPIStatements(context.Context, string) ([]realtime.XAPIStatement, error)
	MonthlySessionRecord(context.Context, string, []string, string, time.Time, time.Time) (realtime.MonthlySessionRecord, error)
}

type OrganizationResolver interface {
	SmartClassroomModuleEnabled(context.Context, string) (bool, error)
	ValidateSmartClassroomScope(context.Context, string, string, string) (bool, error)
	CanTeacherControlSmartClassroom(context.Context, string, string, string, string) (bool, error)
	CanStudentJoinSmartClassroom(context.Context, string, string, string) (bool, error)
	CanStaffViewSmartClassroom(context.Context, string, string, string) (bool, error)
	SmartClassroomRoster(context.Context, string, string) ([]string, error)
}

type QuestionResolver interface {
	List(context.Context, string, string, string, int, int) (question.ClassroomQuestionPage, error)
	Resolve(context.Context, []string, string) ([]question.ClassroomQuestion, error)
	ResolveOne(context.Context, string, int) (question.ClassroomQuestion, error)
	ResolveRefs(context.Context, []question.ReviewRef) ([]question.ClassroomQuestion, error)
}

type EventPublisher = realtime.EventPublisher
type EventSubscription = realtime.EventSubscription
type StreamCoordinator = realtime.StreamCoordinator

type Service struct {
	repo      Repository
	org       OrganizationResolver
	questions QuestionResolver
	events    EventPublisher
	pinSecret []byte
	now       func() time.Time
}

func NewService(
	repo Repository,
	org OrganizationResolver,
	questions QuestionResolver,
	events EventPublisher,
	pinSecret string,
) *Service {
	return &Service{
		repo: repo, org: org, questions: questions, events: events,
		pinSecret: []byte(strings.TrimSpace(pinSecret)),
		now:       time.Now,
	}
}

type CreateInput struct {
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

type CreateResult struct {
	Session realtime.Session
	PIN     string
}

type AppendBatchInput struct {
	Label       string
	QuestionIDs []string
}

func (s *Service) emit(ctx context.Context, eventType, sessionID string, data any) {
	if s.events == nil {
		return
	}
	_ = s.events.Publish(ctx, realtime.StreamEvent{
		Type: eventType, SessionID: sessionID, At: s.now().UTC(), Data: data,
	})
}

func (s *Service) moduleEnabled(ctx context.Context, schoolID string) (bool, error) {
	if s.org == nil {
		return false, ErrUnavailable
	}
	return s.org.SmartClassroomModuleEnabled(ctx, schoolID)
}

func (s *Service) validateScope(ctx context.Context, schoolID, classID, subjectID string) error {
	if s.org == nil {
		return ErrUnavailable
	}
	ok, err := s.org.ValidateSmartClassroomScope(ctx, schoolID, classID, subjectID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}
	enabled, err := s.moduleEnabled(ctx, schoolID)
	if err != nil {
		return err
	}
	if !enabled {
		return ErrForbidden
	}
	return nil
}

func (s *Service) canControl(ctx context.Context, actor identity.User, session realtime.Session) error {
	if actor.HasRole(identity.RoleAdmin) {
		return s.validateScope(ctx, session.SchoolID, session.ClassID, session.SubjectID)
	}
	if !actor.HasRole(identity.RoleTeacher) || actor.ID != session.TeacherID || s.org == nil {
		return ErrForbidden
	}
	enabled, err := s.moduleEnabled(ctx, session.SchoolID)
	if err != nil {
		return err
	}
	if !enabled {
		return ErrForbidden
	}
	ok, err := s.org.CanTeacherControlSmartClassroom(
		ctx, actor.ID, session.SchoolID, session.ClassID, session.SubjectID,
	)
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}
	return nil
}

func (s *Service) canView(ctx context.Context, actor identity.User, session realtime.Session) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	enabled, err := s.moduleEnabled(ctx, session.SchoolID)
	if err != nil {
		return err
	}
	if !enabled || s.org == nil {
		return ErrForbidden
	}
	if actor.HasRole(identity.RoleTeacher) {
		if actor.ID != session.TeacherID {
			return ErrForbidden
		}
		ok, err := s.org.CanTeacherControlSmartClassroom(
			ctx, actor.ID, session.SchoolID, session.ClassID, session.SubjectID,
		)
		if err != nil {
			return err
		}
		if !ok {
			return ErrForbidden
		}
		return nil
	}
	if !actor.HasRole(identity.RoleSupervisor) && !actor.HasRole(identity.RoleSchoolAdmin) {
		return ErrForbidden
	}
	ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, session.SchoolID, session.ClassID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}
	return nil
}

func (s *Service) Questions(
	ctx context.Context,
	actor identity.User,
	schoolID, classID, subjectID, search, skillID string,
	page, limit int,
) (question.ClassroomQuestionPage, error) {
	schoolID = strings.TrimSpace(schoolID)
	classID = strings.TrimSpace(classID)
	subjectID = strings.TrimSpace(subjectID)
	skillID = strings.TrimSpace(skillID)
	if schoolID == "" || classID == "" || subjectID == "" {
		return question.ClassroomQuestionPage{}, ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return question.ClassroomQuestionPage{}, ErrForbidden
	}
	if err := s.validateScope(ctx, schoolID, classID, subjectID); err != nil {
		return question.ClassroomQuestionPage{}, err
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		ok, err := s.org.CanTeacherControlSmartClassroom(ctx, actor.ID, schoolID, classID, subjectID)
		if err != nil {
			return question.ClassroomQuestionPage{}, err
		}
		if !ok {
			return question.ClassroomQuestionPage{}, ErrForbidden
		}
	}
	if s.questions == nil {
		return question.ClassroomQuestionPage{}, ErrUnavailable
	}
	return s.questions.List(ctx, subjectID, search, skillID, page, limit)
}

func (s *Service) Create(
	ctx context.Context,
	actor identity.User,
	input CreateInput,
) (CreateResult, error) {
	input.SchoolID = strings.TrimSpace(input.SchoolID)
	input.ClassID = strings.TrimSpace(input.ClassID)
	input.SubjectID = strings.TrimSpace(input.SubjectID)
	input.Day = strings.TrimSpace(input.Day)
	if input.PublishedMode == "" {
		input.PublishedMode = realtime.PublishedSingle
	}
	if input.SchoolID == "" || input.ClassID == "" || input.SubjectID == "" ||
		len(input.QuestionIDs) < 1 || len(input.QuestionIDs) > 30 ||
		len(input.Day) > 40 ||
		(input.PublishedMode != realtime.PublishedSingle && input.PublishedMode != realtime.PublishedBatch) ||
		(input.Period != nil && (*input.Period < 1 || *input.Period > 12)) {
		return CreateResult{}, ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return CreateResult{}, ErrForbidden
	}
	if len(s.pinSecret) == 0 || s.questions == nil || s.org == nil {
		return CreateResult{}, ErrUnavailable
	}
	if err := s.validateScope(ctx, input.SchoolID, input.ClassID, input.SubjectID); err != nil {
		return CreateResult{}, err
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		ok, err := s.org.CanTeacherControlSmartClassroom(
			ctx, actor.ID, input.SchoolID, input.ClassID, input.SubjectID,
		)
		if err != nil {
			return CreateResult{}, err
		}
		if !ok {
			return CreateResult{}, ErrForbidden
		}
	}
	rows, err := s.questions.Resolve(ctx, input.QuestionIDs, input.SubjectID)
	if err != nil {
		return CreateResult{}, err
	}
	if len(input.ChallengeQuestionIDs) > len(rows) ||
		(len(input.ChallengeQuestionIDs) == 0 && input.ChallengeDurationSeconds != nil) {
		return CreateResult{}, ErrInvalidInput
	}
	duration := 60
	if input.ChallengeDurationSeconds != nil {
		duration = *input.ChallengeDurationSeconds
	}
	if duration < 10 || duration > 600 {
		return CreateResult{}, ErrInvalidInput
	}
	challenges := make(map[string]bool, len(input.ChallengeQuestionIDs))
	for _, id := range input.ChallengeQuestionIDs {
		id = strings.TrimSpace(id)
		if id == "" || challenges[id] {
			return CreateResult{}, ErrInvalidInput
		}
		challenges[id] = true
	}
	refs := make([]realtime.QuestionRef, 0, len(rows))
	for _, row := range rows {
		ref := realtime.QuestionRef{ID: row.ID, Version: row.Version}
		if challenges[row.ID] {
			ref.ChallengeDurationSeconds = &duration
			delete(challenges, row.ID)
		}
		refs = append(refs, ref)
	}
	if len(challenges) != 0 {
		return CreateResult{}, ErrInvalidInput
	}
	pin, err := generatePIN()
	if err != nil {
		return CreateResult{}, err
	}
	hash := s.hashPIN(pin)
	session, err := s.repo.CreateSession(ctx, realtime.CreateRecord{
		ActorUserID:   actor.ID,
		SchoolID:      input.SchoolID,
		ClassID:       input.ClassID,
		SubjectID:     input.SubjectID,
		TeacherID:     actor.ID,
		Day:           input.Day,
		Period:        input.Period,
		PublishedMode: input.PublishedMode,
		PINHash:       hash,
		PINExpiresAt:  s.now().UTC().Add(30 * time.Minute),
		Questions:     refs,
	})
	if err != nil {
		return CreateResult{}, err
	}
	return CreateResult{Session: session, PIN: pin}, nil
}

type StaffState struct {
	Session   realtime.Session
	Pinned    []realtime.PinnedQuestion
	Questions []question.ClassroomQuestion
	Aggregate realtime.Aggregate
}

func (s *Service) StaffState(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (StaffState, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return StaffState{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return StaffState{}, err
	}
	pinned, err := s.repo.SessionQuestions(ctx, session.ID)
	if err != nil {
		return StaffState{}, err
	}
	refs := make([]question.ReviewRef, 0, len(pinned))
	for _, item := range pinned {
		refs = append(refs, question.ReviewRef{QuestionID: item.QuestionID, Version: item.QuestionVersion})
	}
	resolved, err := s.questions.ResolveRefs(ctx, refs)
	if err != nil {
		return StaffState{}, err
	}
	aggregate, err := s.repo.Aggregate(ctx, session.ID)
	if err != nil {
		return StaffState{}, err
	}
	return StaffState{Session: session, Pinned: pinned, Questions: resolved, Aggregate: aggregate}, nil
}

func (s *Service) TeacherSessions(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) ([]realtime.Session, error) {
	if !actor.HasRole(identity.RoleTeacher) &&
		!actor.HasRole(identity.RoleAdmin) &&
		!actor.HasRole(identity.RoleSupervisor) &&
		!actor.HasRole(identity.RoleSchoolAdmin) {
		return nil, ErrForbidden
	}

	schoolID = strings.TrimSpace(schoolID)
	if schoolID != "" && !sessionSchoolUUIDPattern.MatchString(schoolID) {
		return nil, ErrInvalidInput
	}

	const limit = 50
	switch {
	case actor.HasRole(identity.RoleAdmin):
		return s.repo.ListAllSessions(ctx, schoolID, limit)
	case actor.HasRole(identity.RoleSupervisor):
		if schoolID != "" {
			ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, schoolID, "")
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
		}
		return s.repo.ListSupervisorSessions(ctx, actor.ID, schoolID, limit)
	case actor.HasRole(identity.RoleSchoolAdmin):
		if schoolID != "" {
			ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, schoolID, "")
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
		}
		return s.repo.ListSchoolAdminSessions(ctx, actor.ID, schoolID, limit)
	case actor.HasRole(identity.RoleTeacher):
		return s.repo.ListTeacherSessions(ctx, actor.ID, schoolID, limit)
	default:
		return nil, ErrForbidden
	}
}

func (s *Service) Start(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	expectedRevision int,
) (realtime.Session, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Session{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Session{}, err
	}
	out, err := s.repo.StartSession(ctx, session.ID, actor.ID, expectedRevision)
	if err == nil {
		s.emit(ctx, "session.started", session.ID, map[string]any{"status": out.Status})
	}
	return out, err
}

func (s *Service) AppendBatch(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	input AppendBatchInput,
) (realtime.Batch, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Batch{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Batch{}, err
	}
	input.Label = strings.TrimSpace(input.Label)
	if len(input.Label) > 160 || len(input.QuestionIDs) < 1 || len(input.QuestionIDs) > 20 {
		return realtime.Batch{}, ErrInvalidInput
	}
	// Reject before resolving questions (bandwidth) when the append would
	// push the session past the total state reads can resolve. The
	// repository re-checks inside its transaction, which serializes
	// concurrent appends on the session row lock.
	pinned, err := s.repo.SessionQuestions(ctx, session.ID)
	if err != nil {
		return realtime.Batch{}, err
	}
	if len(pinned)+len(input.QuestionIDs) > realtime.MaxSessionQuestions {
		return realtime.Batch{}, realtime.ErrSessionQuestionLimit
	}
	rows, err := s.questions.Resolve(ctx, input.QuestionIDs, session.SubjectID)
	if err != nil {
		return realtime.Batch{}, err
	}
	refs := make([]realtime.QuestionRef, 0, len(rows))
	for _, row := range rows {
		refs = append(refs, realtime.QuestionRef{ID: row.ID, Version: row.Version})
	}
	out, err := s.repo.AppendBatch(ctx, realtime.AppendBatchRecord{
		ActorUserID: actor.ID, SessionID: session.ID, Label: input.Label, Questions: refs,
	})
	if err == nil {
		s.emit(ctx, "batch.appended", session.ID, map[string]any{"batchId": out.ID, "batchNumber": out.BatchNumber})
		if len(out.Questions) > 0 && out.Questions[0].PublishedAt != nil {
			s.emit(ctx, "question.published", session.ID, map[string]any{
				"ordinal": out.Questions[0].Ordinal, "mode": session.PublishedMode, "batchId": out.ID,
			})
		}
	}
	return out, err
}

func (s *Service) Publish(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	ordinal int,
) (realtime.Session, error) {
	if ordinal < 0 {
		return realtime.Session{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Session{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Session{}, err
	}
	out, err := s.repo.PublishQuestion(ctx, session.ID, actor.ID, ordinal)
	if err == nil {
		s.emit(ctx, "question.published", session.ID, map[string]any{"ordinal": ordinal, "mode": out.PublishedMode})
	}
	return out, err
}

func (s *Service) Reveal(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	ordinal int,
) (realtime.PinnedQuestion, error) {
	if ordinal < 0 {
		return realtime.PinnedQuestion{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.PinnedQuestion{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.PinnedQuestion{}, err
	}
	out, err := s.repo.RevealQuestion(ctx, session.ID, actor.ID, ordinal)
	if err == nil {
		s.emit(ctx, "question.revealed", session.ID, map[string]any{"ordinal": ordinal})
	}
	return out, err
}

func (s *Service) EndBatch(
	ctx context.Context,
	actor identity.User,
	sessionID, batchID string,
) (realtime.Batch, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Batch{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Batch{}, err
	}
	out, err := s.repo.EndBatch(ctx, session.ID, strings.TrimSpace(batchID), actor.ID)
	if err == nil {
		s.emit(ctx, "batch.ended", session.ID, map[string]any{"batchId": out.ID})
	}
	return out, err
}

func validJoinMethod(method string) bool {
	return method == "pin" || method == "qr" || method == "dashboard_cta"
}

func (s *Service) JoinByPIN(
	ctx context.Context,
	actor identity.User,
	pin, method string,
) (realtime.Participant, realtime.Session, error) {
	pin = strings.TrimSpace(pin)
	method = strings.TrimSpace(method)
	if method == "" {
		method = "pin"
	}
	if !actor.HasRole(identity.RoleStudent) ||
		!regexp.MustCompile("^[0-9]{6}$").MatchString(pin) ||
		!validJoinMethod(method) {
		return realtime.Participant{}, realtime.Session{}, ErrForbidden
	}
	if len(s.pinSecret) == 0 || s.org == nil {
		return realtime.Participant{}, realtime.Session{}, ErrUnavailable
	}
	session, err := s.repo.FindLiveByPINHash(ctx, s.hashPIN(pin))
	if err != nil {
		return realtime.Participant{}, realtime.Session{}, err
	}
	participant, err := s.joinSession(ctx, actor, session, method)
	return participant, session, err
}

func (s *Service) Join(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.Participant, realtime.Session, error) {
	if !actor.HasRole(identity.RoleStudent) {
		return realtime.Participant{}, realtime.Session{}, ErrForbidden
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Participant{}, realtime.Session{}, err
	}
	if session.Status != realtime.SessionLive {
		return realtime.Participant{}, realtime.Session{}, ErrNotFound
	}
	participant, err := s.joinSession(ctx, actor, session, "dashboard_cta")
	return participant, session, err
}

func (s *Service) joinSession(
	ctx context.Context,
	actor identity.User,
	session realtime.Session,
	method string,
) (realtime.Participant, error) {
	enabled, err := s.moduleEnabled(ctx, session.SchoolID)
	if err != nil {
		return realtime.Participant{}, err
	}
	if !enabled {
		return realtime.Participant{}, ErrForbidden
	}
	ok, err := s.org.CanStudentJoinSmartClassroom(ctx, actor.ID, session.SchoolID, session.ClassID)
	if err != nil {
		return realtime.Participant{}, err
	}
	if !ok {
		return realtime.Participant{}, ErrForbidden
	}
	participant, err := s.repo.JoinSession(ctx, session.ID, actor.ID, method)
	if err == nil {
		s.emit(ctx, "participant.joined", session.ID, map[string]any{
			"studentId": actor.ID,
			"method":    method,
			"status":    participant.AttendanceStatus,
		})
	}
	return participant, err
}

func (s *Service) StudentState(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.StudentState, error) {
	if !actor.HasRole(identity.RoleStudent) {
		return realtime.StudentState{}, ErrForbidden
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.StudentState{}, err
	}
	participant, participantErr := s.repo.Participant(ctx, session.ID, actor.ID)
	if participantErr != nil || participant.JoinedAt == nil {
		return realtime.StudentState{}, ErrForbidden
	}
	enabled, err := s.moduleEnabled(ctx, session.SchoolID)
	if err != nil {
		return realtime.StudentState{}, err
	}
	if !enabled && session.Status == realtime.SessionLive {
		return realtime.StudentState{}, ErrForbidden
	}
	pinned, err := s.repo.SessionQuestions(ctx, session.ID)
	if err != nil {
		return realtime.StudentState{}, err
	}
	selected := selectPublishedQuestions(session, pinned)
	refs := make([]question.ReviewRef, 0, len(selected))
	for _, item := range selected {
		refs = append(refs, question.ReviewRef{QuestionID: item.QuestionID, Version: item.QuestionVersion})
	}
	resolved, err := s.questions.ResolveRefs(ctx, refs)
	if err != nil {
		return realtime.StudentState{}, err
	}
	byRef := map[string]question.ClassroomQuestion{}
	for _, row := range resolved {
		byRef[row.ID+":"+itoa(row.Version)] = row
	}
	responses, err := s.repo.StudentResponses(ctx, session.ID, actor.ID)
	if err != nil {
		return realtime.StudentState{}, err
	}
	out := realtime.StudentState{
		SessionID:             session.ID,
		Status:                session.Status,
		PublishedMode:         session.PublishedMode,
		ActiveBatchID:         session.ActiveBatchID,
		ActiveQuestionOrdinal: session.ActiveQuestionOrdinal,
		Questions:             []realtime.StudentQuestion{},
		ServerNow:             s.now().UTC(),
	}
	for _, item := range selected {
		row, ok := byRef[item.QuestionID+":"+itoa(item.QuestionVersion)]
		if !ok {
			continue
		}
		studentQuestion := realtime.StudentQuestion{
			Ordinal:                item.Ordinal,
			BatchID:                item.BatchID,
			Active:                 session.ActiveBatchID != "" && item.BatchID == session.ActiveBatchID,
			QuestionID:             item.QuestionID,
			QuestionVersion:        item.QuestionVersion,
			Text:                   row.TextContent,
			ImageAssetID:           row.ImageAssetID,
			ImageAlt:               row.ImageAlt,
			OptionsEmbeddedInImage: row.OptionsEmbeddedInImage,
			Difficulty:             row.Difficulty,
			Revealed:               item.RevealedAt != nil,
			ChallengeEndsAt:        item.ChallengeEndsAt,
			Options:                make([]realtime.StudentOption, 0, len(row.Options)),
		}
		for _, option := range row.Options {
			studentQuestion.Options = append(studentQuestion.Options, realtime.StudentOption{
				Index: option.Index, Text: option.Text, AssetID: option.AssetID,
			})
		}
		if response, ok := responses[item.Ordinal]; ok {
			value := response.SelectedOptionIndex
			studentQuestion.SelectedOptionIndex = &value
		}
		if item.RevealedAt != nil {
			studentQuestion.CorrectOptionIndex = row.CorrectOptionIndex
			studentQuestion.Explanation = row.Explanation
		}
		out.Questions = append(out.Questions, studentQuestion)
	}
	challenge, err := s.repo.CompetitionState(ctx, session.ID)
	if err != nil {
		return realtime.StudentState{}, err
	}
	out.Challenge = challenge
	return out, nil
}

func (s *Service) Answer(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	ordinal, selectedOptionIndex int,
) (realtime.Response, error) {
	if !actor.HasRole(identity.RoleStudent) || ordinal < 0 || selectedOptionIndex < 0 {
		return realtime.Response{}, ErrForbidden
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Response{}, err
	}
	enabled, err := s.moduleEnabled(ctx, session.SchoolID)
	if err != nil {
		return realtime.Response{}, err
	}
	if !enabled {
		return realtime.Response{}, ErrForbidden
	}
	if _, err = s.repo.Participant(ctx, session.ID, actor.ID); err != nil {
		return realtime.Response{}, ErrForbidden
	}
	pinned, err := s.repo.QuestionByOrdinal(ctx, session.ID, ordinal)
	if err != nil {
		return realtime.Response{}, err
	}
	row, err := s.questions.ResolveOne(ctx, pinned.QuestionID, pinned.QuestionVersion)
	if err != nil {
		return realtime.Response{}, err
	}
	if selectedOptionIndex >= len(row.Options) || row.CorrectOptionIndex == nil {
		return realtime.Response{}, ErrInvalidInput
	}
	out, err := s.repo.UpsertAnswer(
		ctx, session.ID, actor.ID, ordinal, selectedOptionIndex, selectedOptionIndex == *row.CorrectOptionIndex,
	)
	if err == nil {
		s.emit(ctx, "response.updated", session.ID, map[string]any{"ordinal": ordinal})
	}
	return out, err
}

func (s *Service) Presentation(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.Presentation, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Presentation{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.Presentation{}, err
	}
	pinned, err := s.repo.SessionQuestions(ctx, session.ID)
	if err != nil {
		return realtime.Presentation{}, err
	}
	selected := selectPublishedQuestions(session, pinned)
	refs := make([]question.ReviewRef, 0, len(selected))
	for _, item := range selected {
		refs = append(refs, question.ReviewRef{QuestionID: item.QuestionID, Version: item.QuestionVersion})
	}
	resolved, err := s.questions.ResolveRefs(ctx, refs)
	if err != nil {
		return realtime.Presentation{}, err
	}
	byRef := map[string]question.ClassroomQuestion{}
	for _, row := range resolved {
		byRef[row.ID+":"+itoa(row.Version)] = row
	}
	questions := make([]realtime.StudentQuestion, 0, len(selected))
	for _, item := range selected {
		row, ok := byRef[item.QuestionID+":"+itoa(item.QuestionVersion)]
		if !ok {
			continue
		}
		presented := realtime.StudentQuestion{
			Ordinal:                item.Ordinal,
			BatchID:                item.BatchID,
			Active:                 session.ActiveBatchID != "" && item.BatchID == session.ActiveBatchID,
			QuestionID:             item.QuestionID,
			QuestionVersion:        item.QuestionVersion,
			Text:                   row.TextContent,
			ImageAssetID:           row.ImageAssetID,
			ImageAlt:               row.ImageAlt,
			OptionsEmbeddedInImage: row.OptionsEmbeddedInImage,
			Difficulty:             row.Difficulty,
			Revealed:               item.RevealedAt != nil,
			ChallengeEndsAt:        item.ChallengeEndsAt,
			Options:                make([]realtime.StudentOption, 0, len(row.Options)),
		}
		for _, option := range row.Options {
			presented.Options = append(presented.Options, realtime.StudentOption{
				Index: option.Index, Text: option.Text, AssetID: option.AssetID,
			})
		}
		if item.RevealedAt != nil {
			presented.CorrectOptionIndex = row.CorrectOptionIndex
			presented.Explanation = row.Explanation
		}
		questions = append(questions, presented)
	}
	aggregate, err := s.repo.Aggregate(ctx, session.ID)
	if err != nil {
		return realtime.Presentation{}, err
	}
	challenge, err := s.repo.CompetitionState(ctx, session.ID)
	if err != nil {
		return realtime.Presentation{}, err
	}
	return realtime.Presentation{
		SessionID:             session.ID,
		Status:                session.Status,
		PublishedMode:         session.PublishedMode,
		ActiveBatchID:         session.ActiveBatchID,
		ActiveQuestionOrdinal: session.ActiveQuestionOrdinal,
		Questions:             questions,
		Aggregate:             aggregate,
		Challenge:             challenge,
	}, nil
}

func (s *Service) Aggregate(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.Aggregate, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Aggregate{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.Aggregate{}, err
	}
	return s.repo.Aggregate(ctx, session.ID)
}

func (s *Service) Attendance(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.AttendanceSnapshot, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.AttendanceSnapshot{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.AttendanceSnapshot{}, err
	}
	if s.org == nil {
		return realtime.AttendanceSnapshot{}, ErrUnavailable
	}
	roster, err := s.org.SmartClassroomRoster(ctx, session.SchoolID, session.ClassID)
	if err != nil {
		return realtime.AttendanceSnapshot{}, err
	}
	participants, err := s.repo.Participants(ctx, session.ID)
	if err != nil {
		return realtime.AttendanceSnapshot{}, err
	}
	byStudent := make(map[string]realtime.Participant, len(participants))
	for _, participant := range participants {
		byStudent[participant.StudentID] = participant
	}
	out := realtime.AttendanceSnapshot{
		SessionID: session.ID,
		Expected:  len(roster),
		Rows:      make([]realtime.AttendanceRow, 0, len(roster)),
	}
	for _, studentID := range roster {
		participant, exists := byStudent[studentID]
		row := realtime.AttendanceRow{StudentID: studentID, AttendanceStatus: realtime.AttendanceAbsent}
		if exists {
			row.JoinedAt = participant.JoinedAt
			row.JoinedMethod = participant.JoinedMethod
			row.AttendanceStatus = participant.AttendanceStatus
			row.AttendanceOverriddenBy = participant.AttendanceOverriddenBy
			row.AttendanceOverriddenAt = participant.AttendanceOverriddenAt
			if participant.JoinedAt != nil {
				out.Joined++
			}
		}
		switch row.AttendanceStatus {
		case realtime.AttendancePresent:
			out.Present++
		case realtime.AttendanceLate:
			out.Late++
		case realtime.AttendanceExcused:
			out.Excused++
		default:
			out.Absent++
		}
		out.Rows = append(out.Rows, row)
	}
	return out, nil
}

func (s *Service) SetAttendance(
	ctx context.Context,
	actor identity.User,
	sessionID, studentID string,
	status realtime.AttendanceStatus,
) (realtime.Participant, error) {
	studentID = strings.TrimSpace(studentID)
	if !realtime.ValidAttendanceStatus(status) || studentID == "" {
		return realtime.Participant{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Participant{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Participant{}, err
	}
	if s.org == nil {
		return realtime.Participant{}, ErrUnavailable
	}
	allowed, err := s.org.CanStudentJoinSmartClassroom(ctx, studentID, session.SchoolID, session.ClassID)
	if err != nil {
		return realtime.Participant{}, err
	}
	if !allowed {
		return realtime.Participant{}, ErrForbidden
	}
	out, err := s.repo.SetAttendance(ctx, session.ID, studentID, actor.ID, status)
	if err == nil {
		s.emit(ctx, "attendance.updated", session.ID, map[string]any{
			"studentId": studentID,
			"status":    status,
		})
	}
	return out, err
}

func (s *Service) ConfigureCompetition(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	durationSeconds int,
) (realtime.CompetitionState, error) {
	if durationSeconds < 10 || durationSeconds > 600 {
		return realtime.CompetitionState{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.CompetitionState{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.CompetitionState{}, err
	}
	out, err := s.repo.ConfigureCompetition(ctx, session.ID, actor.ID, durationSeconds)
	if err == nil {
		s.emit(ctx, "competition.updated", session.ID, out)
	}
	return out, err
}

func (s *Service) EndCompetition(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.CompetitionState, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.CompetitionState{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.CompetitionState{}, err
	}
	out, err := s.repo.EndCompetition(ctx, session.ID, actor.ID)
	if err == nil {
		s.emit(ctx, "competition.updated", session.ID, out)
	}
	return out, err
}

func (s *Service) Competition(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.Competition, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Competition{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.Competition{}, err
	}
	out, err := s.repo.Competition(ctx, session.ID)
	if err != nil {
		return realtime.Competition{}, err
	}
	if !out.ResultsRevealed && !out.State.Expired {
		// Solving is still running: names and per-student results stay
		// locked for students and the projector; only the respondent
		// count is visible until the teacher ends/reveals.
		out.Leaderboard = []realtime.CompetitionStanding{}
	}
	return out, nil
}

func (s *Service) ChallengeState(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (*realtime.CompetitionState, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return nil, err
	}
	if actor.HasRole(identity.RoleStudent) {
		participant, participantErr := s.repo.Participant(ctx, session.ID, actor.ID)
		if participantErr != nil || participant.JoinedAt == nil {
			return nil, ErrForbidden
		}
		enabled, enabledErr := s.moduleEnabled(ctx, session.SchoolID)
		if enabledErr != nil {
			return nil, enabledErr
		}
		if !enabled {
			return nil, ErrForbidden
		}
	} else if err = s.canView(ctx, actor, session); err != nil {
		return nil, err
	}
	return s.repo.CompetitionState(ctx, session.ID)
}

func (s *Service) End(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.ReportSnapshot, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.ReportSnapshot{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.ReportSnapshot{}, err
	}
	if s.org == nil {
		return realtime.ReportSnapshot{}, ErrUnavailable
	}
	roster, err := s.org.SmartClassroomRoster(ctx, session.SchoolID, session.ClassID)
	if err != nil {
		return realtime.ReportSnapshot{}, err
	}
	report, err := s.repo.FinalizeSession(ctx, session.ID, actor.ID, roster)
	if err == nil {
		s.emit(ctx, "session.ended", session.ID, map[string]any{"status": realtime.SessionEnded})
	}
	return report, err
}

func (s *Service) Report(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.ReportSnapshot, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.ReportSnapshot{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.ReportSnapshot{}, err
	}
	return s.repo.GetReport(ctx, session.ID)
}

func (s *Service) StreamSnapshot(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (any, error) {
	if actor.HasRole(identity.RoleStudent) {
		return s.StudentState(ctx, actor, sessionID)
	}
	return s.Presentation(ctx, actor, sessionID)
}

type CreatePollInput struct {
	Type               realtime.PollType
	Prompt             string
	Options            []string
	CorrectOptionIndex *int
	TimeLimitSeconds   int
}

type HandRaiseSummary struct {
	RaisedHands  []realtime.HandRaise
	MyHandRaised bool
}

type ScheduleRemedialInput struct {
	Title            string
	SkillID          string
	SkillName        string
	ScheduledAt      string
	DurationMinutes  int
	Provider         realtime.RemedialProvider
	MeetingURL       string
	TargetStudentIDs []string
}

func (s *Service) canStudentAccessSession(
	ctx context.Context,
	actor identity.User,
	session realtime.Session,
) error {
	if !actor.HasRole(identity.RoleStudent) {
		return ErrForbidden
	}
	participant, err := s.repo.Participant(ctx, session.ID, actor.ID)
	if err != nil || participant.JoinedAt == nil {
		return ErrForbidden
	}
	enabled, err := s.moduleEnabled(ctx, session.SchoolID)
	if err != nil {
		return err
	}
	if !enabled && session.Status == realtime.SessionLive {
		return ErrForbidden
	}
	return nil
}

func (s *Service) GetWhiteboard(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.WhiteboardState, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.WhiteboardState{}, err
	}
	if actor.HasRole(identity.RoleStudent) {
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return realtime.WhiteboardState{}, err
		}
	} else if err = s.canView(ctx, actor, session); err != nil {
		return realtime.WhiteboardState{}, err
	}
	return s.repo.GetWhiteboard(ctx, session.ID)
}

func (s *Service) SaveWhiteboard(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	theme realtime.WhiteboardTheme,
	elements json.RawMessage,
) (realtime.WhiteboardState, error) {
	if !realtime.ValidWhiteboardTheme(theme) {
		return realtime.WhiteboardState{}, ErrInvalidInput
	}
	var parsed []json.RawMessage
	if len(elements) == 0 || json.Unmarshal(elements, &parsed) != nil || parsed == nil || len(parsed) > 500 {
		return realtime.WhiteboardState{}, ErrInvalidInput
	}
	for _, rawEl := range parsed {
		var obj map[string]any
		if len(rawEl) == 0 || json.Unmarshal(rawEl, &obj) != nil || obj == nil {
			return realtime.WhiteboardState{}, ErrInvalidInput
		}
		tool, _ := obj["tool"].(string)
		if !realtime.ValidWhiteboardTool(strings.TrimSpace(tool)) {
			return realtime.WhiteboardState{}, ErrInvalidInput
		}
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.WhiteboardState{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.WhiteboardState{}, err
	}
	out, err := s.repo.SaveWhiteboard(ctx, session.ID, actor.ID, theme, elements)
	if err == nil {
		s.emit(ctx, "whiteboard.updated", session.ID, map[string]any{
			"theme":    out.Theme,
			"revision": out.Revision,
		})
	}
	return out, err
}

func (s *Service) ActivePoll(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (*realtime.Poll, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return nil, err
	}
	studentID := ""
	if actor.HasRole(identity.RoleStudent) {
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return nil, err
		}
		studentID = actor.ID
	} else if err = s.canView(ctx, actor, session); err != nil {
		return nil, err
	}
	poll, err := s.repo.GetActivePoll(ctx, session.ID, studentID)
	if err != nil || poll == nil {
		return poll, err
	}
	if actor.HasRole(identity.RoleStudent) && poll.Status == realtime.PollActive {
		poll.CorrectOptionIndex = nil
	}
	return poll, nil
}

func (s *Service) CreatePoll(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	input CreatePollInput,
) (realtime.Poll, error) {
	if !realtime.ValidPollType(input.Type) {
		return realtime.Poll{}, ErrInvalidInput
	}
	prompt := strings.TrimSpace(input.Prompt)
	if prompt == "" || len([]rune(prompt)) > 500 {
		return realtime.Poll{}, ErrInvalidInput
	}
	options := make([]string, 0, len(input.Options))
	for _, opt := range input.Options {
		trimmed := strings.TrimSpace(opt)
		if trimmed == "" || len([]rune(trimmed)) > 200 {
			return realtime.Poll{}, ErrInvalidInput
		}
		options = append(options, trimmed)
	}
	if len(options) < 2 || len(options) > 8 {
		return realtime.Poll{}, ErrInvalidInput
	}
	if input.CorrectOptionIndex != nil && (*input.CorrectOptionIndex < 0 || *input.CorrectOptionIndex >= len(options)) {
		return realtime.Poll{}, ErrInvalidInput
	}
	timeLimit := input.TimeLimitSeconds
	if timeLimit == 0 {
		timeLimit = 45
	}
	if timeLimit < 10 || timeLimit > 600 {
		return realtime.Poll{}, ErrInvalidInput
	}

	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Poll{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Poll{}, err
	}
	out, err := s.repo.CreatePoll(ctx, realtime.CreatePollRecord{
		ActorUserID:        actor.ID,
		SessionID:          session.ID,
		Type:               input.Type,
		Prompt:             prompt,
		Options:            options,
		CorrectOptionIndex: input.CorrectOptionIndex,
		TimeLimitSeconds:   timeLimit,
	})
	if err == nil {
		s.emit(ctx, "poll.opened", session.ID, map[string]any{"pollId": out.ID})
	}
	return out, err
}

func (s *Service) VotePoll(
	ctx context.Context,
	actor identity.User,
	sessionID, pollID string,
	optionIndex int,
) (realtime.Poll, error) {
	if optionIndex < 0 {
		return realtime.Poll{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Poll{}, err
	}
	if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
		return realtime.Poll{}, err
	}
	if session.Status != realtime.SessionLive {
		return realtime.Poll{}, ErrConflict
	}
	out, err := s.repo.VotePoll(ctx, session.ID, strings.TrimSpace(pollID), actor.ID, optionIndex)
	if err == nil {
		if out.Status == realtime.PollActive {
			out.CorrectOptionIndex = nil
		}
		s.emit(ctx, "poll.updated", session.ID, map[string]any{
			"pollId":     out.ID,
			"totalVotes": out.TotalVotes,
		})
	}
	return out, err
}

func (s *Service) ClosePoll(
	ctx context.Context,
	actor identity.User,
	sessionID, pollID string,
) (realtime.Poll, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Poll{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Poll{}, err
	}
	out, err := s.repo.ClosePoll(ctx, session.ID, strings.TrimSpace(pollID), actor.ID)
	if err == nil {
		s.emit(ctx, "poll.closed", session.ID, map[string]any{"pollId": out.ID})
	}
	return out, err
}

func (s *Service) RaisedHands(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (HandRaiseSummary, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return HandRaiseSummary{}, err
	}
	isStudent := actor.HasRole(identity.RoleStudent)
	if isStudent {
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return HandRaiseSummary{}, err
		}
	} else if err = s.canView(ctx, actor, session); err != nil {
		return HandRaiseSummary{}, err
	}
	rows, err := s.repo.ListRaisedHands(ctx, session.ID)
	if err != nil {
		return HandRaiseSummary{}, err
	}
	if isStudent {
		mine := false
		for _, row := range rows {
			if row.StudentID == actor.ID {
				mine = true
				break
			}
		}
		return HandRaiseSummary{RaisedHands: []realtime.HandRaise{}, MyHandRaised: mine}, nil
	}
	return HandRaiseSummary{RaisedHands: rows}, nil
}

func (s *Service) RaiseHand(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.HandRaise, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.HandRaise{}, err
	}
	if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
		return realtime.HandRaise{}, err
	}
	out, err := s.repo.RaiseHand(ctx, session.ID, actor.ID)
	if err == nil {
		s.emit(ctx, "hand.raised", session.ID, map[string]any{"studentId": actor.ID})
	}
	return out, err
}

func (s *Service) LowerHand(
	ctx context.Context,
	actor identity.User,
	sessionID, studentID string,
) error {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return err
	}
	targetID := strings.TrimSpace(studentID)
	if actor.HasRole(identity.RoleStudent) {
		if targetID != "" && targetID != actor.ID {
			return ErrForbidden
		}
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return err
		}
		targetID = actor.ID
	} else {
		if err = s.canControl(ctx, actor, session); err != nil {
			return err
		}
		if targetID == "" {
			return ErrInvalidInput
		}
	}
	err = s.repo.LowerHand(ctx, session.ID, targetID, actor.ID)
	if err == nil {
		s.emit(ctx, "hand.lowered", session.ID, map[string]any{"studentId": targetID})
	}
	return err
}

func parseScheduledAt(raw string) (time.Time, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Time{}, ErrInvalidInput
	}
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02T15:04:05", "2006-01-02T15:04"} {
		if parsed, err := time.Parse(layout, raw); err == nil {
			return parsed.UTC(), nil
		}
	}
	return time.Time{}, ErrInvalidInput
}

func validMeetingURL(raw string) bool {
	if raw == "" {
		return true
	}
	if strings.HasPrefix(raw, "/") {
		return !strings.HasPrefix(raw, "//")
	}
	parsed, err := url.Parse(raw)
	return err == nil && (parsed.Scheme == "https" || parsed.Scheme == "http") && parsed.Host != ""
}

func (s *Service) ScheduleRemedial(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	input ScheduleRemedialInput,
) (realtime.RemedialSchedule, error) {
	title := strings.TrimSpace(input.Title)
	if len([]rune(title)) < 2 || len([]rune(title)) > 240 {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	scheduledAt, err := parseScheduledAt(input.ScheduledAt)
	if err != nil {
		return realtime.RemedialSchedule{}, err
	}
	duration := input.DurationMinutes
	if duration == 0 {
		duration = 45
	}
	if duration < 15 || duration > 180 {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	provider := input.Provider
	if provider == "" {
		provider = realtime.RemedialInternal
	}
	if !realtime.ValidRemedialProvider(provider) {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	meetingURL := strings.TrimSpace(input.MeetingURL)
	if len(meetingURL) > 500 || !validMeetingURL(meetingURL) {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	skillID := strings.TrimSpace(input.SkillID)
	if skillID != "" && !sessionSchoolUUIDPattern.MatchString(skillID) {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	skillName := strings.TrimSpace(input.SkillName)
	if len([]rune(skillName)) > 240 {
		return realtime.RemedialSchedule{}, ErrInvalidInput
	}
	targets := make([]string, 0, len(input.TargetStudentIDs))
	seenTargets := map[string]struct{}{}
	for _, id := range input.TargetStudentIDs {
		trimmed := strings.TrimSpace(id)
		if !sessionSchoolUUIDPattern.MatchString(trimmed) {
			return realtime.RemedialSchedule{}, ErrInvalidInput
		}
		if _, dup := seenTargets[trimmed]; !dup {
			seenTargets[trimmed] = struct{}{}
			targets = append(targets, trimmed)
		}
	}

	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.RemedialSchedule{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.RemedialSchedule{}, err
	}
	if len(targets) > 0 {
		if s.org == nil {
			return realtime.RemedialSchedule{}, ErrUnavailable
		}
		roster, err := s.org.SmartClassroomRoster(ctx, session.SchoolID, session.ClassID)
		if err != nil {
			return realtime.RemedialSchedule{}, err
		}
		allowed := make(map[string]struct{}, len(roster))
		for _, studentID := range roster {
			allowed[studentID] = struct{}{}
		}
		for _, studentID := range targets {
			if _, ok := allowed[studentID]; !ok {
				return realtime.RemedialSchedule{}, ErrInvalidInput
			}
		}
	}

	return s.repo.CreateRemedialSchedule(ctx, realtime.CreateRemedialScheduleRecord{
		SourceSessionID:  session.ID,
		SchoolID:         session.SchoolID,
		ClassID:          session.ClassID,
		SubjectID:        session.SubjectID,
		TeacherID:        actor.ID,
		SkillID:          skillID,
		SkillName:        skillName,
		Title:            title,
		ScheduledAt:      scheduledAt,
		DurationMinutes:  duration,
		Provider:         provider,
		MeetingURL:       meetingURL,
		TargetStudentIDs: targets,
	})
}

func (s *Service) RemedialSchedules(
	ctx context.Context,
	actor identity.User,
	schoolID, sessionID string,
) ([]realtime.RemedialSchedule, error) {
	if !actor.HasRole(identity.RoleTeacher) &&
		!actor.HasRole(identity.RoleAdmin) &&
		!actor.HasRole(identity.RoleSupervisor) &&
		!actor.HasRole(identity.RoleSchoolAdmin) {
		return nil, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if schoolID != "" && !sessionSchoolUUIDPattern.MatchString(schoolID) {
		return nil, ErrInvalidInput
	}
	sessionID = strings.TrimSpace(sessionID)
	if sessionID != "" && !sessionSchoolUUIDPattern.MatchString(sessionID) {
		return nil, ErrInvalidInput
	}
	const limit = 50
	switch {
	case actor.HasRole(identity.RoleAdmin):
		return s.repo.ListAllRemedialSchedules(ctx, schoolID, sessionID, limit)
	case actor.HasRole(identity.RoleSupervisor):
		if schoolID != "" {
			if s.org == nil {
				return nil, ErrUnavailable
			}
			ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, schoolID, "")
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
		}
		return s.repo.ListSupervisorRemedialSchedules(ctx, actor.ID, schoolID, sessionID, limit)
	case actor.HasRole(identity.RoleSchoolAdmin):
		if schoolID != "" {
			if s.org == nil {
				return nil, ErrUnavailable
			}
			ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, schoolID, "")
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
		}
		return s.repo.ListSchoolAdminRemedialSchedules(ctx, actor.ID, schoolID, sessionID, limit)
	case actor.HasRole(identity.RoleTeacher):
		return s.repo.ListTeacherRemedialSchedules(ctx, actor.ID, schoolID, sessionID, limit)
	default:
		return nil, ErrForbidden
	}
}

func (s *Service) XAPIStatements(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) ([]realtime.XAPIStatement, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return nil, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return nil, err
	}
	return s.repo.SynthesizeXAPIStatements(ctx, session.ID)
}

// MonthlySessionRecord returns one calendar month (Asia/Riyadh) of the
// student's ended smart-classroom work. Authorization and aggregation live
// in the repository query; teacher-only actors are rejected here.
func (s *Service) MonthlySessionRecord(
	ctx context.Context,
	actor identity.User,
	studentID, month string,
) (realtime.MonthlySessionRecord, error) {
	studentID = strings.TrimSpace(studentID)
	month = strings.TrimSpace(month)
	if !sessionSchoolUUIDPattern.MatchString(studentID) {
		return realtime.MonthlySessionRecord{}, ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleStudent) &&
		!actor.HasRole(identity.RoleParent) && !actor.HasRole(identity.RoleSupervisor) &&
		!actor.HasRole(identity.RoleSchoolAdmin) {
		return realtime.MonthlySessionRecord{}, ErrForbidden
	}
	location, err := time.LoadLocation("Asia/Riyadh")
	if err != nil {
		location = time.FixedZone("Asia/Riyadh", 3*60*60)
	}
	if month == "" {
		month = s.now().In(location).Format("2006-01")
	}
	start, err := time.ParseInLocation("2006-01", month, location)
	if err != nil || start.Format("2006-01") != month {
		return realtime.MonthlySessionRecord{}, ErrInvalidInput
	}
	roles := make([]string, 0, len(actor.Roles))
	for _, role := range actor.Roles {
		roles = append(roles, string(role))
	}
	return s.repo.MonthlySessionRecord(ctx, actor.ID, roles, studentID, start.UTC(), start.AddDate(0, 1, 0).UTC())
}

func selectPublishedQuestions(
	session realtime.Session,
	pinned []realtime.PinnedQuestion,
) []realtime.PinnedQuestion {
	selected := make([]realtime.PinnedQuestion, 0, len(pinned))
	for _, item := range pinned {
		if item.PublishedAt == nil {
			continue
		}
		if session.PublishedMode == realtime.PublishedSingle {
			if session.ActiveQuestionOrdinal != nil && item.Ordinal == *session.ActiveQuestionOrdinal {
				selected = append(selected, item)
			}
			continue
		}
		// Batch mode: every published question stays visible so earlier
		// batches remain readable (and revealed keys stay on screen) when
		// a new batch is pushed; StudentQuestion.Active marks the current
		// batch. Answering is still restricted to the active batch by the
		// repository.
		selected = append(selected, item)
	}
	return selected
}

func (s *Service) hashPIN(pin string) string {
	mac := hmac.New(sha256.New, s.pinSecret)
	_, _ = mac.Write([]byte(pin))
	return hex.EncodeToString(mac.Sum(nil))
}

func generatePIN() (string, error) {
	value, err := rand.Int(rand.Reader, big.NewInt(900000))
	if err != nil {
		return "", err
	}
	return leftPadSix(int(value.Int64()) + 100000), nil
}

func leftPadSix(value int) string {
	raw := itoa(value)
	for len(raw) < 6 {
		raw = "0" + raw
	}
	return raw
}

func itoa(value int) string {
	if value == 0 {
		return "0"
	}
	negative := value < 0
	if negative {
		value = -value
	}
	buffer := [32]byte{}
	position := len(buffer)
	for value > 0 {
		position--
		buffer[position] = byte('0' + value%10)
		value /= 10
	}
	if negative {
		position--
		buffer[position] = '-'
	}
	return string(buffer[position:])
}
