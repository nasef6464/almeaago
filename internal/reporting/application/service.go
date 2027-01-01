package application

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

var (
	ErrForbidden    = reporting.ErrForbidden
	ErrInvalidInput = errors.New("invalid reporting request")
	ErrTooLarge     = errors.New("reporting export too large")
)

const (
	DefaultStudentLimit = 500
	DefaultResultLimit  = 2000
	DefaultAttemptLimit = 3000
	MaxStudentLimit     = 1000
	MaxResultLimit      = 5000
	MaxAttemptLimit     = 5000
	MaxPageLimit        = 100
	MaxExportRows       = 5000
)

// Match the canonical text form of every UUID that PostgreSQL can return.
var uuidPattern = regexp.MustCompile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

type Repository interface {
	ResolveScope(context.Context, identity.User, reporting.Query) (reporting.ResolvedScope, error)
	Overview(context.Context, reporting.ResolvedScope, reporting.Query) (reporting.Overview, error)
	Results(context.Context, reporting.ResolvedScope, reporting.Query, int, int) (reporting.ResultPage, error)
	ExportResults(context.Context, reporting.ResolvedScope, reporting.Query, int) ([]reporting.ResultItem, int, error)
}

type Service struct {
	repo                         Repository
	now                          func() time.Time
	goalCoverageShadowEnabled    bool
	syntheticIntelligencePreview bool
}

func NewService(repo Repository, options ...func(*Service)) *Service {
	s := &Service{repo: repo, now: time.Now}
	for _, option := range options {
		option(s)
	}
	return s
}

func normalizeQuery(input reporting.Query) (reporting.Query, error) {
	input.SchoolID = strings.TrimSpace(input.SchoolID)
	input.ClassID = strings.TrimSpace(input.ClassID)
	input.PathID = strings.TrimSpace(input.PathID)
	input.SubjectID = strings.TrimSpace(input.SubjectID)
	input.SkillID = strings.TrimSpace(input.SkillID)
	input.AssessmentID = strings.TrimSpace(input.AssessmentID)
	input.StudentID = strings.TrimSpace(input.StudentID)
	for _, value := range []string{input.SchoolID, input.ClassID, input.PathID, input.SubjectID, input.SkillID, input.AssessmentID, input.StudentID} {
		if value != "" && !uuidPattern.MatchString(value) {
			return reporting.Query{}, ErrInvalidInput
		}
	}
	if input.ClassID != "" && input.SchoolID == "" {
		return reporting.Query{}, ErrInvalidInput
	}
	if input.FromAt != nil {
		value := input.FromAt.UTC()
		input.FromAt = &value
	}
	if input.ToAt != nil {
		value := input.ToAt.UTC()
		input.ToAt = &value
	}
	if input.FromAt != nil && input.ToAt != nil && !input.FromAt.Before(*input.ToAt) {
		return reporting.Query{}, ErrInvalidInput
	}
	if input.StudentLimit == 0 {
		input.StudentLimit = DefaultStudentLimit
	}
	if input.ResultLimit == 0 {
		input.ResultLimit = DefaultResultLimit
	}
	if input.AttemptLimit == 0 {
		input.AttemptLimit = DefaultAttemptLimit
	}
	if input.StudentLimit < 1 || input.StudentLimit > MaxStudentLimit ||
		input.ResultLimit < 1 || input.ResultLimit > MaxResultLimit ||
		input.AttemptLimit < 1 || input.AttemptLimit > MaxAttemptLimit {
		return reporting.Query{}, ErrInvalidInput
	}
	return input, nil
}

func ensureSupportedActor(actor identity.User) error {
	if strings.TrimSpace(actor.ID) == "" {
		return ErrForbidden
	}
	if actor.HasRole(identity.RoleAdmin) ||
		actor.HasRole(identity.RoleSchoolAdmin) ||
		actor.HasRole(identity.RoleSupervisor) ||
		actor.HasRole(identity.RoleTeacher) ||
		actor.HasRole(identity.RoleStudent) {
		return nil
	}
	return ErrForbidden
}

func (s *Service) Overview(
	ctx context.Context,
	actor identity.User,
	input reporting.Query,
) (reporting.Overview, error) {
	if err := ensureSupportedActor(actor); err != nil {
		return reporting.Overview{}, err
	}
	input, err := normalizeQuery(input)
	if err != nil {
		return reporting.Overview{}, err
	}
	if input.StudentID != "" || input.AssessmentID != "" {
		return reporting.Overview{}, ErrInvalidInput
	}
	scope, err := s.repo.ResolveScope(ctx, actor, input)
	if err != nil {
		return reporting.Overview{}, err
	}
	return s.repo.Overview(ctx, scope, input)
}

func (s *Service) Results(
	ctx context.Context,
	actor identity.User,
	input reporting.Query,
	page, limit int,
) (reporting.ResultPage, error) {
	if err := ensureSupportedActor(actor); err != nil {
		return reporting.ResultPage{}, err
	}
	input, err := normalizeQuery(input)
	if err != nil {
		return reporting.ResultPage{}, err
	}
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}
	if page > 10000 || limit > MaxPageLimit {
		return reporting.ResultPage{}, ErrInvalidInput
	}
	scope, err := s.repo.ResolveScope(ctx, actor, input)
	if err != nil {
		return reporting.ResultPage{}, err
	}
	if !scope.CanDetail {
		return reporting.ResultPage{}, ErrForbidden
	}
	return s.repo.Results(ctx, scope, input, page, limit)
}

func (s *Service) exportRows(
	ctx context.Context,
	actor identity.User,
	input reporting.Query,
) ([]reporting.ResultItem, int, error) {
	if err := ensureSupportedActor(actor); err != nil {
		return nil, 0, err
	}
	input, err := normalizeQuery(input)
	if err != nil {
		return nil, 0, err
	}
	scope, err := s.repo.ResolveScope(ctx, actor, input)
	if err != nil {
		return nil, 0, err
	}
	// Exported rows are named individual results. Export permission alone
	// must not bypass a missing detail permission (or vice versa).
	if !scope.CanDetail || !scope.CanExport {
		return nil, 0, ErrForbidden
	}
	rows, total, err := s.repo.ExportResults(ctx, scope, input, MaxExportRows+1)
	if err != nil {
		return nil, 0, err
	}
	if total > MaxExportRows || len(rows) > MaxExportRows {
		return nil, total, ErrTooLarge
	}
	return rows, total, nil
}

// PreparedExport is an authorized, bounded export whose rows are already
// loaded and validated. Splitting preparation from writing lets the HTTP
// handler stream the file straight to the socket once every error that must
// become a JSON response is known, instead of buffering a second full copy
// of the file in memory next to the rows.
type PreparedExport struct {
	total int
	write func(context.Context, io.Writer) error
}

func (p *PreparedExport) Total() int {
	if p == nil {
		return 0
	}
	return p.total
}

// Write streams the prepared export. Errors after this point are writer
// (client disconnect) errors; authorization, size and content errors are
// all reported by the Prepare step before any byte is written.
func (p *PreparedExport) Write(ctx context.Context, writer io.Writer) error {
	return p.write(ctx, writer)
}

func (s *Service) PrepareExportCSV(ctx context.Context, actor identity.User, input reporting.Query) (*PreparedExport, error) {
	rows, total, err := s.exportRows(ctx, actor, input)
	prepared := &PreparedExport{total: total}
	if err != nil {
		return prepared, err
	}
	prepared.write = func(_ context.Context, writer io.Writer) error {
		_, err := writeCSVRows(rows, total, writer)
		return err
	}
	return prepared, nil
}

func (s *Service) ExportCSV(ctx context.Context, actor identity.User, input reporting.Query, writer io.Writer) (int, error) {
	prepared, err := s.PrepareExportCSV(ctx, actor, input)
	if err != nil {
		return prepared.Total(), err
	}
	if err := prepared.Write(ctx, writer); err != nil {
		return 0, err
	}
	return prepared.Total(), nil
}

func writeCSVRows(rows []reporting.ResultItem, total int, writer io.Writer) (int, error) {
	var err error
	if _, err = writer.Write([]byte{0xEF, 0xBB, 0xBF}); err != nil {
		return 0, err
	}
	csvWriter := csv.NewWriter(writer)
	if err = csvWriter.Write([]string{
		"attempt_id", "student_id", "student_name", "assessment_id", "assessment_version", "title",
		"path_id", "subject_id", "score", "passed", "correct", "wrong", "unanswered", "time_spent_seconds", "finalized_at",
	}); err != nil {
		return 0, err
	}
	for _, row := range rows {
		record := []string{
			sanitizeCSVCell(row.AttemptID), sanitizeCSVCell(row.StudentID), sanitizeCSVCell(row.StudentName),
			sanitizeCSVCell(row.AssessmentID), strconv.Itoa(row.AssessmentVersion), sanitizeCSVCell(row.Title),
			sanitizeCSVCell(row.PathID), sanitizeCSVCell(row.SubjectID), fmt.Sprintf("%.3f", row.Score), strconv.FormatBool(row.Passed),
			strconv.Itoa(row.CorrectAnswers), strconv.Itoa(row.WrongAnswers), strconv.Itoa(row.Unanswered),
			strconv.Itoa(row.TimeSpentSeconds), row.FinalizedAt.UTC().Format(time.RFC3339),
		}
		if err = csvWriter.Write(record); err != nil {
			return 0, err
		}
	}
	csvWriter.Flush()
	if err = csvWriter.Error(); err != nil {
		return 0, err
	}
	return total, nil
}

// sanitizeCSVCell neutralizes spreadsheet formula injection (=, +, -, @, tab, CR)
// while preserving visible text content in Arabic and English reports.
func sanitizeCSVCell(value string) string {
	trimmed := strings.TrimLeft(value, " \t\r\n")
	if trimmed == "" {
		return value
	}
	switch trimmed[0] {
	case '=', '+', '-', '@':
		return "'" + value
	}
	if value[0] == '\t' || value[0] == '\r' {
		return "'" + value
	}
	return value
}
