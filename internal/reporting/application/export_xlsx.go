package application

import (
	"archive/zip"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"strconv"
	"time"
	"unicode/utf8"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

// Keep this a bounded, single-sheet, data-only SpreadsheetML export. Text is
// never compiled as a formula; the authorization and row cap match CSV.
var ErrExportContent = errors.New("report contains text that cannot be exported losslessly to Excel")

const maxWorkbookTextBytes = 4 << 20
const maxExcelCellUTF16 = 32767

var spreadsheetEscapes = regexp.MustCompile(`(?i)_x[0-9a-f]{4}_`)

var xlsxHeaders = [...]string{"معرّف المحاولة", "معرّف الطالب", "اسم الطالب", "معرّف الاختبار", "إصدار الاختبار", "عنوان الاختبار", "معرّف المسار", "معرّف المادة", "الدرجة", "اجتاز", "صحيح", "خطأ", "غير مجاب", "الوقت بالثواني", "وقت التسليم (UTC)"}

type xlsxCell struct{ kind, value string }

func textCell(s string) xlsxCell { return xlsxCell{"inlineStr", s} }
func intCell(n int) xlsxCell     { return xlsxCell{"n", strconv.Itoa(n)} }
func resultCells(r reporting.ResultItem) []xlsxCell {
	passed := "0"
	if r.Passed {
		passed = "1"
	}
	return []xlsxCell{textCell(r.AttemptID), textCell(r.StudentID), textCell(r.StudentName),
		textCell(r.AssessmentID), intCell(r.AssessmentVersion), textCell(r.Title), textCell(r.PathID), textCell(r.SubjectID),
		{"n", fmt.Sprintf("%.3f", r.Score)}, {"b", passed}, intCell(r.CorrectAnswers), intCell(r.WrongAnswers), intCell(r.Unanswered), intCell(r.TimeSpentSeconds), textCell(r.FinalizedAt.UTC().Format(time.RFC3339))}
}

func validSpreadsheetText(value string) bool {
	if !utf8.ValidString(value) || spreadsheetEscapes.MatchString(value) {
		return false
	}
	units := 0
	for _, r := range value {
		if (r < 0x20 && r != '\t' && r != '\n' && r != '\r') || r == 0xfffe || r == 0xffff {
			return false
		}
		units++
		if r > 0xffff {
			units++
		}
		if units > maxExcelCellUTF16 {
			return false
		}
	}
	return true
}

func (s *Service) PrepareExportXLSX(ctx context.Context, actor identity.User, input reporting.Query) (*PreparedExport, error) {
	rows, total, err := s.exportRows(ctx, actor, input)
	prepared := &PreparedExport{total: total}
	if err != nil {
		return prepared, err
	}
	// Preflight the entire bounded data set, before producing any bytes. Reject
	// illegal XML or reserved spreadsheet escapes instead of silently altering data.
	textBytes := 0
	for _, row := range rows {
		if err = ctx.Err(); err != nil {
			return prepared, err
		}
		if math.IsNaN(row.Score) || math.IsInf(row.Score, 0) {
			return prepared, ErrExportContent
		}
		for _, cell := range resultCells(row) {
			if cell.kind != "inlineStr" {
				continue
			}
			if !validSpreadsheetText(cell.value) {
				return prepared, ErrExportContent
			}
			textBytes += len(cell.value)
			if textBytes > maxWorkbookTextBytes {
				return prepared, ErrTooLarge
			}
		}
	}
	prepared.write = func(ctx context.Context, writer io.Writer) error {
		return writeResultWorkbook(ctx, writer, rows)
	}
	return prepared, nil
}

func (s *Service) ExportXLSX(ctx context.Context, actor identity.User, input reporting.Query, writer io.Writer) (int, error) {
	prepared, err := s.PrepareExportXLSX(ctx, actor, input)
	if err != nil {
		// Preserve the historical totals: content/context failures report 0,
		// size failures report the row total.
		if errors.Is(err, ErrTooLarge) {
			return prepared.Total(), err
		}
		if errors.Is(err, ErrForbidden) || errors.Is(err, ErrInvalidInput) {
			return prepared.Total(), err
		}
		return 0, err
	}
	if err := prepared.Write(ctx, writer); err != nil {
		return 0, err
	}
	return prepared.Total(), nil
}

const xlsxContentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`
const xlsxRootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
const xlsxWorkbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="نتائج الاختبارات" sheetId="1" r:id="rId1"/></sheets></workbook>`
const xlsxWorkbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
const xlsxStyles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
const xlsxSheetStart = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols><col min="1" max="2" width="37" customWidth="1"/><col min="3" max="3" width="28" customWidth="1"/><col min="4" max="4" width="37" customWidth="1"/><col min="5" max="5" width="15" customWidth="1"/><col min="6" max="6" width="38" customWidth="1"/><col min="7" max="8" width="37" customWidth="1"/><col min="9" max="14" width="15" customWidth="1"/><col min="15" max="15" width="30" customWidth="1"/></cols><sheetData>`

func writeResultWorkbook(ctx context.Context, w io.Writer, rows []reporting.ResultItem) error {
	z := zip.NewWriter(w)
	for _, part := range []struct{ name, xml string }{{"[Content_Types].xml", xlsxContentTypes}, {"_rels/.rels", xlsxRootRels}, {"xl/workbook.xml", xlsxWorkbook}, {"xl/_rels/workbook.xml.rels", xlsxWorkbookRels}, {"xl/styles.xml", xlsxStyles}} {
		f, err := z.Create(part.name)
		if err != nil {
			return err
		}
		if _, err = io.WriteString(f, part.xml); err != nil {
			return err
		}
	}
	sheet, err := z.Create("xl/worksheets/sheet1.xml")
	if err != nil {
		return err
	}
	if _, err = io.WriteString(sheet, xlsxSheetStart); err != nil {
		return err
	}
	header := make([]xlsxCell, len(xlsxHeaders))
	for i, h := range xlsxHeaders {
		header[i] = textCell(h)
	}
	if err = writeSpreadsheetRow(sheet, 1, header, true); err != nil {
		return err
	}
	for i, row := range rows {
		if err = ctx.Err(); err != nil {
			return err
		}
		if err = writeSpreadsheetRow(sheet, i+2, resultCells(row), false); err != nil {
			return err
		}
	}
	if _, err = fmt.Fprintf(sheet, `</sheetData><autoFilter ref="A1:O%d"/></worksheet>`, len(rows)+1); err != nil {
		return err
	}
	return z.Close()
}

func writeSpreadsheetRow(w io.Writer, row int, cells []xlsxCell, header bool) error {
	if _, err := fmt.Fprintf(w, `<row r="%d">`, row); err != nil {
		return err
	}
	for i, cell := range cells {
		style := ""
		if header {
			style = ` s="1"`
		}
		if _, err := fmt.Fprintf(w, `<c r="%c%d" t="%s"%s>`, 'A'+i, row, cell.kind, style); err != nil {
			return err
		}
		if cell.kind == "inlineStr" {
			if _, err := io.WriteString(w, `<is><t xml:space="preserve">`); err != nil {
				return err
			}
			if err := xml.EscapeText(w, []byte(cell.value)); err != nil {
				return err
			}
			if _, err := io.WriteString(w, "</t></is>"); err != nil {
				return err
			}
		} else {
			if _, err := fmt.Fprintf(w, "<v>%s</v>", cell.value); err != nil {
				return err
			}
		}
		if _, err := io.WriteString(w, "</c>"); err != nil {
			return err
		}
	}
	_, err := io.WriteString(w, "</row>")
	return err
}
