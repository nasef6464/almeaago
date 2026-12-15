package domain

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"
)

var (
	ErrNotFound     = errors.New("classroom resource not found")
	ErrConflict     = errors.New("classroom state conflict")
	ErrInvalidInput = errors.New("invalid classroom input")
	// ErrSessionQuestionLimit rejects an append that would push a session
	// past MaxSessionQuestions; it wraps ErrInvalidInput so generic
	// validation handling still applies where the specific case is unknown.
	ErrSessionQuestionLimit = fmt.Errorf("classroom session question limit exceeded: %w", ErrInvalidInput)
)

// MaxSessionQuestions bounds the total questions pinned to one session
// (30 at creation plus appended batches of 20). It is also the bound state
// reads resolve in one call, so appends must never exceed it: a session
// above the read bound would fail every staff/student/projector state read.
const MaxSessionQuestions = 200

type SessionStatus string

const (
	SessionDraft     SessionStatus = "draft"
	SessionScheduled SessionStatus = "scheduled"
	SessionLive      SessionStatus = "live"
	SessionEnded     SessionStatus = "ended"
	SessionArchived  SessionStatus = "archived"
)

type PublishedMode string

const (
	PublishedSingle PublishedMode = "single"
	PublishedBatch  PublishedMode = "batch"
)

type AttendanceStatus string

const (
	AttendancePresent AttendanceStatus = "present"
	AttendanceLate    AttendanceStatus = "late"
	AttendanceAbsent  AttendanceStatus = "absent"
	AttendanceExcused AttendanceStatus = "excused"
)

func ValidAttendanceStatus(status AttendanceStatus) bool {
	return status == AttendancePresent || status == AttendanceLate || status == AttendanceAbsent || status == AttendanceExcused
}

type Session struct {
	ID                    string
	SchoolID              string
	ClassID               string
	SubjectID             string
	TeacherID             string
	Status                SessionStatus
	Day                   string
	Period                *int
	PublishedMode         PublishedMode
	ActiveBatchID         string
	ActiveQuestionOrdinal *int
	PINExpiresAt          time.Time
	Revision              int
	StartedAt             *time.Time
	EndedAt               *time.Time
	CreatedAt             time.Time
	UpdatedAt             time.Time
}

type PinnedQuestion struct {
	Ordinal                  int
	BatchID                  string
	QuestionID               string
	QuestionVersion          int
	PublishedAt              *time.Time
	RevealedAt               *time.Time
	ChallengeDurationSeconds *int
	ChallengeEndsAt          *time.Time
}

type Batch struct {
	ID                       string
	SessionID                string
	BatchNumber              int
	Label                    string
	StartedAt                *time.Time
	EndedAt                  *time.Time
	CompetitionEnabled       bool
	ChallengeDurationSeconds *int
	TimerStartedAt           *time.Time
	TimerEndsAt              *time.Time
	CreatedAt                time.Time
	Questions                []PinnedQuestion
}

type Participant struct {
	SessionID              string
	StudentID              string
	JoinedAt               *time.Time
	JoinedMethod           string
	AttendanceStatus       AttendanceStatus
	AttendanceOverriddenBy string
	AttendanceOverriddenAt *time.Time
}

type Response struct {
	SessionID           string
	QuestionOrdinal     int
	StudentID           string
	SelectedOptionIndex int
	IsCorrect           bool
	SubmittedAt         time.Time
	UpdatedAt           time.Time
}

type QuestionAggregate struct {
	Ordinal       int
	QuestionID    string
	ResponseCount int
	CorrectCount  int
	Distribution  map[string]int
}

type Aggregate struct {
	SessionID             string
	Status                SessionStatus
	ActiveBatchID         string
	ActiveQuestionOrdinal *int
	JoinedCount           int
	Questions             []QuestionAggregate
}

type StudentQuestion struct {
	Ordinal                int
	BatchID                string
	Active                 bool
	QuestionID             string
	QuestionVersion        int
	Text                   string
	ImageAssetID           string
	ImageAlt               string
	OptionsEmbeddedInImage bool
	Options                []StudentOption
	Difficulty             string
	Revealed               bool
	CorrectOptionIndex     *int
	Explanation            string
	SelectedOptionIndex    *int
	ChallengeEndsAt        *time.Time
}

type StudentOption struct {
	Index   int
	Text    string
	AssetID string
}

type StudentState struct {
	SessionID             string
	Status                SessionStatus
	PublishedMode         PublishedMode
	ActiveBatchID         string
	ActiveQuestionOrdinal *int
	Questions             []StudentQuestion
	Challenge             *CompetitionState
	ServerNow             time.Time
}

type Presentation struct {
	SessionID             string
	Status                SessionStatus
	PublishedMode         PublishedMode
	ActiveBatchID         string
	ActiveQuestionOrdinal *int
	Questions             []StudentQuestion
	Aggregate             Aggregate
	Challenge             *CompetitionState
}

type CreateRecord struct {
	ActorUserID   string
	SchoolID      string
	ClassID       string
	SubjectID     string
	TeacherID     string
	Day           string
	Period        *int
	PublishedMode PublishedMode
	PINHash       string
	PINExpiresAt  time.Time
	Questions     []QuestionRef
}

type QuestionRef struct {
	ID                       string
	Version                  int
	ChallengeDurationSeconds *int
}

type AppendBatchRecord struct {
	ActorUserID string
	SessionID   string
	Label       string
	Questions   []QuestionRef
}

type ReportSnapshot struct {
	SessionID   string
	Snapshot    json.RawMessage
	FinalizedAt time.Time
}

type AttendanceRow struct {
	StudentID              string
	JoinedAt               *time.Time
	JoinedMethod           string
	AttendanceStatus       AttendanceStatus
	AttendanceOverriddenBy string
	AttendanceOverriddenAt *time.Time
}

type AttendanceSnapshot struct {
	SessionID string
	Expected  int
	Joined    int
	Present   int
	Late      int
	Absent    int
	Excused   int
	Rows      []AttendanceRow
}

type CompetitionState struct {
	SessionID                string
	ActiveBatchID            string
	CompetitionEnabled       bool
	ChallengeDurationSeconds *int
	TimerStartedAt           *time.Time
	TimerEndsAt              *time.Time
	Expired                  bool
	ServerNow                time.Time
}

type CompetitionStanding struct {
	StudentID       string
	StudentName     string
	Answered        int
	Correct         int
	Accuracy        int
	Score           int
	LastSubmittedAt *time.Time
}

type Competition struct {
	State            CompetitionState
	ParticipantCount int
	// ResultsRevealed is false while solving is still running: standings
	// (names, correct counts, scores) stay locked and only the respondent
	// count is exposed. It turns true when the teacher ends the
	// competition, its timer expires, or every active-batch question is
	// revealed.
	ResultsRevealed bool
	Leaderboard     []CompetitionStanding
}

type StreamEvent struct {
	Type      string
	SessionID string
	At        time.Time
	Data      any
}

type WhiteboardTheme string

const (
	WhiteboardWhite          WhiteboardTheme = "white"
	WhiteboardMathGrid       WhiteboardTheme = "math_grid"
	WhiteboardLined          WhiteboardTheme = "lined"
	WhiteboardDarkChalkboard WhiteboardTheme = "dark_chalkboard"
)

func ValidWhiteboardTheme(theme WhiteboardTheme) bool {
	return theme == WhiteboardWhite ||
		theme == WhiteboardMathGrid ||
		theme == WhiteboardLined ||
		theme == WhiteboardDarkChalkboard
}

func ValidWhiteboardTool(tool string) bool {
	switch tool {
	case "pen", "highlighter", "eraser", "line", "arrow", "rectangle", "circle", "triangle", "coordinate_plane", "text", "formula":
		return true
	default:
		return false
	}
}

type WhiteboardState struct {
	SessionID string
	Theme     WhiteboardTheme
	Elements  json.RawMessage
	Revision  int
	UpdatedBy string
	UpdatedAt *time.Time
}

type PollType string

const (
	PollOptions4  PollType = "options_4"
	PollOptions2  PollType = "options_2"
	PollTrueFalse PollType = "true_false"
	PollOpenVote  PollType = "open_vote"
)

func ValidPollType(t PollType) bool {
	return t == PollOptions4 || t == PollOptions2 || t == PollTrueFalse || t == PollOpenVote
}

type PollStatus string

const (
	PollActive PollStatus = "active"
	PollClosed PollStatus = "closed"
)

type Poll struct {
	ID                 string
	SessionID          string
	Type               PollType
	Prompt             string
	Options            []string
	CorrectOptionIndex *int
	TimeLimitSeconds   int
	Status             PollStatus
	StartedAt          time.Time
	ClosedAt           *time.Time
	Counts             map[string]int
	TotalVotes         int
	MyVote             *int
}

type CreatePollRecord struct {
	ActorUserID        string
	SessionID          string
	Type               PollType
	Prompt             string
	Options            []string
	CorrectOptionIndex *int
	TimeLimitSeconds   int
}

type HandRaise struct {
	SessionID   string
	StudentID   string
	StudentName string
	RaisedAt    time.Time
}

type RemedialProvider string

const (
	RemedialInternal   RemedialProvider = "internal"
	RemedialTeams      RemedialProvider = "teams"
	RemedialZoom       RemedialProvider = "zoom"
	RemedialGoogleMeet RemedialProvider = "google_meet"
)

func ValidRemedialProvider(provider RemedialProvider) bool {
	return provider == RemedialInternal ||
		provider == RemedialTeams ||
		provider == RemedialZoom ||
		provider == RemedialGoogleMeet
}

type RemedialSchedule struct {
	ID               string
	SourceSessionID  string
	SchoolID         string
	ClassID          string
	SubjectID        string
	TeacherID        string
	SkillID          string
	SkillName        string
	Title            string
	ScheduledAt      time.Time
	DurationMinutes  int
	Provider         RemedialProvider
	MeetingURL       string
	TargetStudentIDs []string
	Status           string
	CreatedAt        time.Time
}

type CreateRemedialScheduleRecord struct {
	SourceSessionID  string
	SchoolID         string
	ClassID          string
	SubjectID        string
	TeacherID        string
	SkillID          string
	SkillName        string
	Title            string
	ScheduledAt      time.Time
	DurationMinutes  int
	Provider         RemedialProvider
	MeetingURL       string
	TargetStudentIDs []string
}

type XAPIAccount struct {
	HomePage string `json:"homePage"`
	Name     string `json:"name"`
}

type XAPIActor struct {
	Name    string      `json:"name"`
	Account XAPIAccount `json:"account"`
}

type XAPIVerb struct {
	ID      string            `json:"id"`
	Display map[string]string `json:"display"`
}

type XAPIObjectDefinition struct {
	Name        map[string]string `json:"name,omitempty"`
	Description map[string]string `json:"description,omitempty"`
	Type        string            `json:"type,omitempty"`
}

type XAPIObject struct {
	ID         string                `json:"id"`
	Definition *XAPIObjectDefinition `json:"definition,omitempty"`
}

type XAPIScore struct {
	Raw    *float64 `json:"raw,omitempty"`
	Min    *float64 `json:"min,omitempty"`
	Max    *float64 `json:"max,omitempty"`
	Scaled *float64 `json:"scaled,omitempty"`
}

type XAPIResult struct {
	Score      *XAPIScore `json:"score,omitempty"`
	Success    *bool      `json:"success,omitempty"`
	Completion *bool      `json:"completion,omitempty"`
	Response   string     `json:"response,omitempty"`
}

type XAPIStatement struct {
	ID        string      `json:"id"`
	Timestamp time.Time   `json:"timestamp"`
	Actor     XAPIActor   `json:"actor"`
	Verb      XAPIVerb    `json:"verb"`
	Object    XAPIObject  `json:"object"`
	Result    *XAPIResult `json:"result,omitempty"`
}

// MonthlySessionRecord is the student's smart-classroom work for one month,
// aggregated server-side from classroom participants/responses only. It is
// deliberately separate from assessment reports and independent platform
// work, and carries no other students, answers, or answer keys.
type MonthlySessionRecord struct {
	StudentID         string
	PeriodStart       time.Time
	PeriodEnd         time.Time
	SessionsAttended  int
	PresentCount      int
	LateCount         int
	AbsentCount       int
	ExcusedCount      int
	QuestionsAnswered int
	CorrectAnswers    int
	Accuracy          *float64
	Sessions          []MonthlySessionEntry
	Skills            []MonthlySessionSkill
	DailyTrend        []MonthlySessionDay
}

type MonthlySessionEntry struct {
	SessionID        string
	StartedAt        *time.Time
	EndedAt          *time.Time
	SubjectName      string
	ClassName        string
	AttendanceStatus AttendanceStatus
	Answered         int
	Correct          int
	Accuracy         *float64
}

type MonthlySessionSkill struct {
	SkillID   string
	SkillName string
	Answered  int
	Correct   int
	Accuracy  *float64
	Sessions  int
	LastSeen  *time.Time
}

type MonthlySessionDay struct {
	Date     string
	Sessions int
	Answered int
	Correct  int
	Accuracy *float64
}
