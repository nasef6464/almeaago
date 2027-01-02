package application

import (
	"context"
	"encoding/json"

	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// The realtime repository port is split by capability so a future consumer can
// depend on only the operations it uses. Repository remains the composite used
// by the existing service and keeps all current implementations compatible.
type SessionStore interface {
	StaffSessionHistory(context.Context, realtime.SessionHistoryFilter) (realtime.SessionHistoryPage, error)
	CreateSession(context.Context, realtime.CreateRecord) (realtime.Session, error)
	GetSession(context.Context, string) (realtime.Session, error)
	FindLiveByPINHash(context.Context, string) (realtime.Session, error)
	ListStudentLiveSessions(context.Context, string, int) ([]realtime.StudentLiveSession, error)
	ListTeacherSessions(context.Context, string, string, int) ([]realtime.Session, error)
	ListSupervisorSessions(context.Context, string, string, int) ([]realtime.Session, error)
	ListSchoolAdminSessions(context.Context, string, string, int) ([]realtime.Session, error)
	ListAllSessions(context.Context, string, int) ([]realtime.Session, error)
	StartSession(context.Context, string, string, int) (realtime.Session, error)
	FinalizeSession(context.Context, string, string, []string) (realtime.ReportSnapshot, error)
	GetReport(context.Context, string) (realtime.ReportSnapshot, error)
	PeriodReport(context.Context, realtime.PeriodReportFilter) (realtime.PeriodReport, error)
	ParentClassroomSessions(context.Context, string, string) ([]realtime.ParentClassroomSession, bool, error)
}

type QuestionStore interface {
	SessionQuestions(context.Context, string) ([]realtime.PinnedQuestion, error)
	QuestionByOrdinal(context.Context, string, int) (realtime.PinnedQuestion, error)
	PublishQuestion(context.Context, string, string, int) (realtime.Session, error)
	RevealQuestion(context.Context, string, string, int) (realtime.PinnedQuestion, error)
}

type BatchStore interface {
	AppendBatch(context.Context, realtime.AppendBatchRecord) (realtime.Batch, error)
	EndBatch(context.Context, string, string, string) (realtime.Batch, error)
}

type ParticipantStore interface {
	JoinSession(context.Context, string, string, string) (realtime.Participant, error)
	Participant(context.Context, string, string) (realtime.Participant, error)
	Participants(context.Context, string) ([]realtime.Participant, error)
	SetAttendance(context.Context, string, string, string, realtime.AttendanceStatus) (realtime.Participant, error)
	UpsertAnswer(context.Context, string, string, int, int, bool) (realtime.Response, error)
	StudentResponses(context.Context, string, string) (map[int]realtime.Response, error)
	Aggregate(context.Context, string) (realtime.Aggregate, error)
	ProjectorProgress(context.Context, string) ([]realtime.ProjectorProgressRow, error)
}

type CompetitionStore interface {
	CompetitionState(context.Context, string) (*realtime.CompetitionState, error)
	ConfigureCompetition(context.Context, string, string, int) (realtime.CompetitionState, error)
	EndCompetition(context.Context, string, string) (realtime.CompetitionState, error)
	Competition(context.Context, string) (realtime.Competition, error)
}

type WhiteboardStore interface {
	GetWhiteboard(context.Context, string) (realtime.WhiteboardState, error)
	SaveWhiteboard(context.Context, string, string, realtime.WhiteboardTheme, json.RawMessage) (realtime.WhiteboardState, error)
}

type PollStore interface {
	CreatePoll(context.Context, realtime.CreatePollRecord) (realtime.Poll, error)
	GetActivePoll(context.Context, string, string) (*realtime.Poll, error)
	VotePoll(context.Context, string, string, string, int) (realtime.Poll, error)
	ClosePoll(context.Context, string, string, string) (realtime.Poll, error)
}

type HandRaiseStore interface {
	RaiseHand(context.Context, string, string) (realtime.HandRaise, error)
	LowerHand(context.Context, string, string, string) error
	ListRaisedHands(context.Context, string) ([]realtime.HandRaise, error)
}

type RemedialStore interface {
	CreateRemedialSchedule(context.Context, realtime.CreateRemedialScheduleRecord) (realtime.RemedialSchedule, error)
	ListTeacherRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error)
	ListSupervisorRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error)
	ListSchoolAdminRemedialSchedules(context.Context, string, string, string, int) ([]realtime.RemedialSchedule, error)
	ListAllRemedialSchedules(context.Context, string, string, int) ([]realtime.RemedialSchedule, error)
}

type XAPIStore interface {
	SynthesizeXAPIStatements(context.Context, string) ([]realtime.XAPIStatement, error)
}

type Repository interface {
	SessionStore
	QuestionStore
	BatchStore
	ParticipantStore
	CompetitionStore
	WhiteboardStore
	PollStore
	HandRaiseStore
	RemedialStore
	XAPIStore
}

type OrganizationResolver interface {
	HasSchoolPermission(context.Context, string, string, string) (bool, error)
	SmartClassroomModuleEnabled(context.Context, string) (bool, error)
	ValidateSmartClassroomScope(context.Context, string, string, string) (bool, error)
	CanTeacherControlSmartClassroom(context.Context, string, string, string, string) (bool, error)
	CanStudentJoinSmartClassroom(context.Context, string, string, string) (bool, error)
	CanStaffViewSmartClassroom(context.Context, string, string, string) (bool, error)
	SmartClassroomRoster(context.Context, string, string) ([]string, error)
	SmartClassroomRosterWithNames(context.Context, string, string) ([]org.ClassroomRosterStudent, error)
}

type QuestionResolver interface {
	List(context.Context, string, string, int, int, question.ClassroomScope) (question.ClassroomQuestionPage, error)
	Resolve(context.Context, []string, string, question.ClassroomScope) ([]question.ClassroomQuestion, error)
	ResolveOne(context.Context, string, int) (question.ClassroomQuestion, error)
	ResolveRefs(context.Context, []question.ReviewRef) ([]question.ClassroomQuestion, error)
}
