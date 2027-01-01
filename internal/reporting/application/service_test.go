package application

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

type reportRepoStub struct {
	scope        reporting.ResolvedScope
	overview     reporting.Overview
	results      reporting.ResultPage
	exportRows   []reporting.ResultItem
	exportTotal  int
	resolveCalls int
	lastQuery    reporting.Query
}

func (s *reportRepoStub) ResolveScope(_ context.Context, _ identity.User, query reporting.Query) (reporting.ResolvedScope, error) {
	s.resolveCalls++
	s.lastQuery = query
	return s.scope, nil
}
func (s *reportRepoStub) Overview(context.Context, reporting.ResolvedScope, reporting.Query) (reporting.Overview, error) {
	return s.overview, nil
}
func (s *reportRepoStub) Results(context.Context, reporting.ResolvedScope, reporting.Query, int, int) (reporting.ResultPage, error) {
	return s.results, nil
}
func (s *reportRepoStub) ExportResults(context.Context, reporting.ResolvedScope, reporting.Query, int) ([]reporting.ResultItem, int, error) {
	return s.exportRows, s.exportTotal, nil
}

func reportActor(role identity.Role) identity.User {
	return identity.User{ID: "actor-1", Roles: []identity.Role{role}}
}

func TestOverviewRejectsParentBeforeRepository(t *testing.T) {
	repo := &reportRepoStub{}
	s := NewService(repo)
	_, err := s.Overview(context.Background(), reportActor(identity.RoleParent), reporting.Query{})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
	if repo.resolveCalls != 0 {
		t.Fatalf("repository must not resolve unsupported actor")
	}
}

func TestOverviewAcceptsUUIDv7ScopeIDs(t *testing.T) {
	repo := &reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool}}
	s := NewService(repo)
	_, err := s.Overview(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{
		SchoolID: "0199aabb-ccdd-7eee-8fff-001122334455",
		ClassID:  "0199aabb-ccdd-7eee-8fff-001122334466",
	})
	if err != nil {
		t.Fatalf("uuidv7 scope should be valid: %v", err)
	}
	if repo.resolveCalls != 1 {
		t.Fatalf("expected one scope resolution, got %d", repo.resolveCalls)
	}
}

func TestResultsFailClosedWhenScopeHasNoDetailPermission(t *testing.T) {
	repo := &reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool, CanDetail: false}}
	s := NewService(repo)
	_, err := s.Results(context.Background(), reportActor(identity.RoleSchoolAdmin), reporting.Query{}, 1, 20)
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected detail permission denial, got %v", err)
	}
}

// Individual export discloses named rows, so export permission alone must not
// bypass a missing detail permission (and vice versa) for either format.
func TestExportRequiresDetailAndExportPermissionsTogether(t *testing.T) {
	for _, scope := range []reporting.ResolvedScope{
		{Kind: reporting.ScopeSchool, CanDetail: false, CanExport: true},
		{Kind: reporting.ScopeSchool, CanDetail: true, CanExport: false},
		{Kind: reporting.ScopeSchool, CanDetail: false, CanExport: false},
	} {
		repo := &reportRepoStub{scope: scope, exportTotal: 1, exportRows: []reporting.ResultItem{{StudentName: "طالب اختبار", Score: 47}}}
		s := NewService(repo)
		var csvOut, xlsxOut bytes.Buffer
		if _, err := s.ExportCSV(context.Background(), reportActor(identity.RoleSchoolAdmin), reporting.Query{}, &csvOut); !errors.Is(err, ErrForbidden) || csvOut.Len() != 0 {
			t.Fatalf("scope %+v: csv export err=%v bytes=%d", scope, err, csvOut.Len())
		}
		if _, err := s.ExportXLSX(context.Background(), reportActor(identity.RoleSchoolAdmin), reporting.Query{}, &xlsxOut); !errors.Is(err, ErrForbidden) || xlsxOut.Len() != 0 {
			t.Fatalf("scope %+v: xlsx export err=%v bytes=%d", scope, err, xlsxOut.Len())
		}
	}
}

func TestExportRejectsOversizedDirectDownload(t *testing.T) {
	repo := &reportRepoStub{
		scope:       reporting.ResolvedScope{Kind: reporting.ScopePlatform, CanDetail: true, CanExport: true},
		exportTotal: MaxExportRows + 1,
	}
	s := NewService(repo)
	var out bytes.Buffer
	_, err := s.ExportCSV(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{}, &out)
	if !errors.Is(err, ErrTooLarge) {
		t.Fatalf("expected direct export cap, got %v", err)
	}
	if out.Len() != 0 {
		t.Fatalf("oversized export must not emit partial csv")
	}
}

func TestExportCSVContainsOnlySummaryColumns(t *testing.T) {
	repo := &reportRepoStub{
		scope: reporting.ResolvedScope{Kind: reporting.ScopeStudent, CanDetail: true, CanExport: true},
		exportRows: []reporting.ResultItem{{
			AttemptID: "attempt-1", StudentID: "student-1", StudentName: "سارة",
			AssessmentID: "assessment-1", AssessmentVersion: 2, Title: "اختبار",
			PathID: "path-1", SubjectID: "subject-1", Score: 82, Passed: true,
			CorrectAnswers: 8, WrongAnswers: 2, Unanswered: 0, TimeSpentSeconds: 300,
		}},
		exportTotal: 1,
	}
	s := NewService(repo)
	var out bytes.Buffer
	total, err := s.ExportCSV(context.Background(), reportActor(identity.RoleStudent), reporting.Query{}, &out)
	if err != nil {
		t.Fatal(err)
	}
	if total != 1 {
		t.Fatalf("unexpected total %d", total)
	}
	text := out.String()
	for _, expected := range []string{"attempt_id", "student_name", "score", "correct", "wrong", "unanswered"} {
		if !strings.Contains(text, expected) {
			t.Fatalf("missing summary column %q", expected)
		}
	}
	for _, forbidden := range []string{"selected_option", "correct_option", "answer_key", "question_text"} {
		if strings.Contains(text, forbidden) {
			t.Fatalf("export leaked answer-level field %q", forbidden)
		}
	}
}

func TestOverviewRejectsInvertedDateRangeBeforeRepository(t *testing.T) {
	repo := &reportRepoStub{}
	s := NewService(repo)
	from := time.Date(2026, 9, 28, 0, 0, 0, 0, time.UTC)
	to := from.Add(-24 * time.Hour)
	_, err := s.Overview(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{FromAt: &from, ToAt: &to})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid date range, got %v", err)
	}
	if repo.resolveCalls != 0 {
		t.Fatal("invalid date range must fail before scope resolution")
	}
}

func TestOverviewNormalizesDateRangeToUTC(t *testing.T) {
	repo := &reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopePlatform}}
	s := NewService(repo)
	loc := time.FixedZone("riyadh", 3*60*60)
	from := time.Date(2026, 9, 1, 0, 0, 0, 0, loc)
	to := time.Date(2026, 10, 1, 0, 0, 0, 0, loc)
	_, err := s.Overview(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{FromAt: &from, ToAt: &to})
	if err != nil {
		t.Fatal(err)
	}
	if repo.lastQuery.FromAt == nil || repo.lastQuery.FromAt.Location() != time.UTC {
		t.Fatalf("expected UTC-normalized from date: %+v", repo.lastQuery.FromAt)
	}
	if repo.lastQuery.ToAt == nil || repo.lastQuery.ToAt.Location() != time.UTC {
		t.Fatalf("expected UTC-normalized to date: %+v", repo.lastQuery.ToAt)
	}
}

func TestExportCSVNeutralizesFormulaInjectionAndWritesUTF8BOM(t *testing.T) {
	repo := &reportRepoStub{
		scope:       reporting.ResolvedScope{Kind: reporting.ScopePlatform, CanDetail: true, CanExport: true},
		exportTotal: 4,
		exportRows: []reporting.ResultItem{
			{
				AttemptID:         "att-1",
				StudentID:         "stu-1",
				StudentName:       "=SUM(A1:A2)",
				AssessmentID:      "ass-1",
				AssessmentVersion: 1,
				Title:             "  +cmd|' /C calc'!A0",
				PathID:            "p-1",
				SubjectID:         "s-1",
				Score:             85.5,
				Passed:            true,
				FinalizedAt:       time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC),
			},
			{
				AttemptID:         "att-2",
				StudentID:         "stu-2",
				StudentName:       "-1+1",
				AssessmentID:      "ass-2",
				AssessmentVersion: 2,
				Title:             "@IMPORTXML",
				PathID:            "p-1",
				SubjectID:         "s-1",
				Score:             90,
				Passed:            true,
				FinalizedAt:       time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC),
			},
			{
				AttemptID:         "att-3",
				StudentID:         "stu-3",
				StudentName:       "\t=HYPERLINK(\"http://evil\")",
				AssessmentID:      "ass-3",
				AssessmentVersion: 1,
				Title:             "اختبار القدرات — اللفظي, والكمي",
				PathID:            "p-1",
				SubjectID:         "s-1",
				Score:             100,
				Passed:            true,
				FinalizedAt:       time.Date(2026, 12, 3, 10, 0, 0, 0, time.UTC),
			},
			{
				AttemptID:         "att-4",
				StudentID:         "stu-4",
				StudentName:       "\r=CMD|' /C calc'!A0",
				AssessmentID:      "ass-4",
				AssessmentVersion: 1,
				Title:             " \"اختبار\"، بالمحارف الخاصة",
				PathID:            "p-1",
				SubjectID:         "s-1",
				Score:             95,
				Passed:            true,
				FinalizedAt:       time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC),
			},
		},
	}
	s := NewService(repo)
	var out strings.Builder
	total, err := s.ExportCSV(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{}, &out)
	if err != nil {
		t.Fatal(err)
	}
	if total != 4 {
		t.Fatalf("expected total 4, got %d", total)
	}
	raw := out.String()
	if !strings.HasPrefix(raw, "\xEF\xBB\xBF") {
		t.Fatal("expected UTF-8 BOM prefix on CSV output")
	}
	records, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(raw, "\xEF\xBB\xBF"))).ReadAll()
	if err != nil {
		t.Fatalf("csv.NewReader failed: %v", err)
	}
	if len(records) != 5 {
		t.Fatalf("expected header + 4 rows, got %d", len(records))
	}
	if records[1][2] != "'=SUM(A1:A2)" || records[1][5] != "'  +cmd|' /C calc'!A0" {
		t.Fatalf("unexpected row 1 parsed cells: %+v", records[1])
	}
	if records[2][2] != "'-1+1" || records[2][5] != "'@IMPORTXML" {
		t.Fatalf("unexpected row 2 parsed cells: %+v", records[2])
	}
	if records[3][2] != "'\t=HYPERLINK(\"http://evil\")" || records[3][5] != "اختبار القدرات — اللفظي, والكمي" {
		t.Fatalf("unexpected row 3 parsed cells: %+v", records[3])
	}
	if records[4][2] != "'\r=CMD|' /C calc'!A0" || records[4][5] != " \"اختبار\"، بالمحارف الخاصة" {
		t.Fatalf("unexpected row 4 parsed cells: %+v", records[4])
	}
}

// Preparation surfaces every JSON-able error before a byte exists, and the
// prepared file then streams identical bytes to the one-shot export.
func TestPreparedExportMatchesOneShotAndFailsBeforeWriting(t *testing.T) {
	repo := &reportRepoStub{
		scope:       reporting.ResolvedScope{Kind: reporting.ScopePlatform, CanDetail: true, CanExport: true},
		exportRows:  []reporting.ResultItem{{AttemptID: "attempt-1", StudentName: "سارة", Score: 82}},
		exportTotal: 1,
	}
	s := NewService(repo)
	var oneShot, streamed bytes.Buffer
	if _, err := s.ExportCSV(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{}, &oneShot); err != nil {
		t.Fatal(err)
	}
	prepared, err := s.PrepareExportCSV(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{})
	if err != nil {
		t.Fatal(err)
	}
	if prepared.Total() != 1 {
		t.Fatalf("prepared total = %d", prepared.Total())
	}
	if err := prepared.Write(context.Background(), &streamed); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(oneShot.Bytes(), streamed.Bytes()) {
		t.Fatal("streamed export differs from one-shot export")
	}

	repo.scope.CanExport = false
	if _, err := s.PrepareExportXLSX(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("prepare forbidden err = %v", err)
	}
}
