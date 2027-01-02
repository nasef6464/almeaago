package application

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func TestExportXLSXUsesAuthorizedRowsAndTypedSafeCells(t *testing.T) {
	repo := &reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool, CanDetail: true, CanExport: true}, exportTotal: 1, exportRows: []reporting.ResultItem{{
		AttemptID: "attempt-1", StudentID: "student-1", StudentName: "=اختبار < & عربي",
		AssessmentID: "assessment-1", AssessmentVersion: 2, Title: "+Math", PathID: "path-1", SubjectID: "subject-1",
		Score: 82.125, Passed: true, CorrectAnswers: 8, WrongAnswers: 2, TimeSpentSeconds: 300, FinalizedAt: time.Date(2026, 12, 29, 10, 0, 0, 0, time.UTC),
	}}}
	var out bytes.Buffer
	s := NewService(repo)
	total, err := s.ExportXLSX(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{SchoolID: "0199aabb-ccdd-7eee-8fff-001122334455"}, &out)
	if err != nil || total != 1 || repo.resolveCalls != 1 || repo.lastQuery.SchoolID == "" {
		t.Fatalf("scope/export: %d, %v, %+v", total, err, repo.lastQuery)
	}
	zr, err := zip.NewReader(bytes.NewReader(out.Bytes()), int64(out.Len()))
	if err != nil {
		t.Fatal(err)
	}
	var sheet []byte
	for _, f := range zr.File {
		if strings.Contains(f.Name, "externalLink") || strings.Contains(f.Name, "vba") {
			t.Fatalf("unexpected active workbook part %q", f.Name)
		}
		if f.Name == "xl/worksheets/sheet1.xml" {
			r, e := f.Open()
			if e != nil {
				t.Fatal(e)
			}
			sheet, e = io.ReadAll(r)
			r.Close()
			if e != nil {
				t.Fatal(e)
			}
		}
	}
	var doc struct {
		Rows []struct {
			Cells []struct {
				Ref     string  `xml:"r,attr"`
				Kind    string  `xml:"t,attr"`
				Text    string  `xml:"is>t"`
				Value   string  `xml:"v"`
				Formula *string `xml:"f"`
			} `xml:"c"`
		} `xml:"sheetData>row"`
	}
	if err = xml.Unmarshal(sheet, &doc); err != nil {
		t.Fatal(err)
	}
	if len(doc.Rows) != 2 || len(doc.Rows[0].Cells) != 15 || len(doc.Rows[1].Cells) != 15 {
		t.Fatalf("wrong shape: %+v", doc.Rows)
	}
	cells := doc.Rows[1].Cells
	if cells[2].Kind != "inlineStr" || cells[2].Text != "=اختبار < & عربي" || cells[5].Text != "+Math" {
		t.Fatalf("unexpected text cells %+v %+v", cells[2], cells[5])
	}
	if cells[4].Kind != "n" || cells[4].Value != "2" || cells[8].Kind != "n" || cells[8].Value != "82.125" || cells[9].Kind != "b" || cells[9].Value != "1" || cells[14].Text != "2026-12-29T10:00:00Z" {
		t.Fatalf("unexpected numeric/date cells %+v", cells)
	}
	for _, c := range cells {
		if c.Formula != nil {
			t.Fatal("formula should never be generated")
		}
	}
	if !bytes.Contains(sheet, []byte(`rightToLeft="1"`)) || !bytes.Contains(sheet, []byte(`autoFilter ref="A1:O2"`)) {
		t.Fatal("report should be printable, RTL and filterable")
	}
}

func TestExportXLSXRejectsBeforeWritingUnauthorizedOversizeOrUnsupported(t *testing.T) {
	s := NewService(&reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool, CanExport: false}})
	var out bytes.Buffer
	if _, err := s.ExportXLSX(context.Background(), reportActor(identity.RoleTeacher), reporting.Query{}, &out); !errors.Is(err, ErrForbidden) || out.Len() != 0 {
		t.Fatalf("forbidden export: %v %d", err, out.Len())
	}
	s = NewService(&reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool, CanDetail: true, CanExport: true}, exportTotal: MaxExportRows + 1})
	if _, err := s.ExportXLSX(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{}, &out); !errors.Is(err, ErrTooLarge) || out.Len() != 0 {
		t.Fatalf("oversized export: %v %d", err, out.Len())
	}
	s = NewService(&reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool, CanDetail: true, CanExport: true}, exportTotal: 1, exportRows: []reporting.ResultItem{{StudentName: "invalid\x00text"}}})
	if _, err := s.ExportXLSX(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{}, &out); err == nil || out.Len() != 0 {
		t.Fatalf("unsupported XML export: %v %d", err, out.Len())
	}
}

func TestExportXLSXRejectsCellLimitAndReservedSpreadsheetEscapes(t *testing.T) {
	for _, name := range []string{strings.Repeat("ع", 32768), strings.Repeat("😀", 16384), "name_x003D_text", string([]byte{0xff})} {
		repo := &reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopePlatform, CanDetail: true, CanExport: true}, exportTotal: 1, exportRows: []reporting.ResultItem{{StudentName: name}}}
		var out bytes.Buffer
		if _, err := NewService(repo).ExportXLSX(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{}, &out); !errors.Is(err, ErrExportContent) || out.Len() != 0 {
			t.Fatalf("expected safe rejection, err=%v bytes=%d", err, out.Len())
		}
	}
}
func BenchmarkScopedResultsExport5000(b *testing.B) {
	rows := make([]reporting.ResultItem, MaxExportRows)
	for i := range rows {
		rows[i] = reporting.ResultItem{StudentName: "طالب اصطناعي للتقارير", Title: "اختبار الرياضيات للشواهد", AssessmentVersion: 1, Score: 75.5, Passed: true, CorrectAnswers: 15, WrongAnswers: 5, TimeSpentSeconds: 360, FinalizedAt: time.Date(2026, 12, 29, 0, 0, 0, 0, time.UTC)}
	}
	s := NewService(&reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopePlatform, CanDetail: true, CanExport: true}, exportTotal: len(rows), exportRows: rows})
	actor := reportActor(identity.RoleAdmin)
	b.Run("CSV", func(b *testing.B) {
		b.ReportAllocs()
		for i := 0; i < b.N; i++ {
			if _, err := s.ExportCSV(context.Background(), actor, reporting.Query{}, io.Discard); err != nil {
				b.Fatal(err)
			}
		}
	})
	b.Run("XLSX", func(b *testing.B) {
		b.ReportAllocs()
		for i := 0; i < b.N; i++ {
			if _, err := s.ExportXLSX(context.Background(), actor, reporting.Query{}, io.Discard); err != nil {
				b.Fatal(err)
			}
		}
	})
}
