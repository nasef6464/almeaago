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
	List(context.Context, string, string, int, int) (question.ClassroomQuestionPage, error)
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

type StaffState struct {
	Session   realtime.Session
	Pinned    []realtime.PinnedQuestion
	Questions []question.ClassroomQuestion
	Aggregate realtime.Aggregate
}

func validJoinMethod(method string) bool {
	return method == "pin" || method == "qr" || method == "dashboard_cta"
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
		if session.ActiveBatchID != "" && item.BatchID == session.ActiveBatchID {
			selected = append(selected, item)
		}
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
