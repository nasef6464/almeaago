package domain

import (
	"errors"
	"strings"
	"testing"
)

func TestDecodeBackupValidateCountsWithoutMaterializing(t *testing.T) {
	body := `{"kind":"almeaa-platform-backup","schemaVersion":1,` +
		`"createdAt":"2026-12-31T00:00:00Z","summary":{"paths":2,"schools":1},` +
		`"collections":{"paths":[{"id":"a","presentation":{"x":[1,2,{"y":"z"}]}},{"id":"b"}],"schools":[{"id":"c"}]}}`
	input, err := DecodeBackupValidate(strings.NewReader(body))
	if err != nil {
		t.Fatalf("decode: %v", err)
	}
	if input.Kind != "almeaa-platform-backup" || input.SchemaVersion != 1 ||
		input.CollectionCounts["paths"] != 2 || input.CollectionCounts["schools"] != 1 ||
		input.Summary["paths"] != 2 {
		t.Fatalf("unexpected input: %+v", input)
	}
}

// The old validate path capped the body at 10 MiB while export had no byte
// cap, so a grown platform exported backups it then refused to validate.
// A synthetic payload past that cap must decode by counting.
func TestDecodeBackupValidateAcceptsPayloadPastOldCap(t *testing.T) {
	row := `{"id":"a0000000-0000-7000-8000-000000000123","description":"` + strings.Repeat("x", 512) + `"}`
	var b strings.Builder
	b.WriteString(`{"kind":"almeaa-platform-backup","schemaVersion":1,"collections":{"lessons":[`)
	const rows = 22000 // ~12 MiB of payload, past the old 10 MiB cap
	for i := 0; i < rows; i++ {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(row)
	}
	b.WriteString(`]}}`)
	if b.Len() <= 10<<20 {
		t.Fatalf("fixture must exceed old cap, got %d bytes", b.Len())
	}
	input, err := DecodeBackupValidate(strings.NewReader(b.String()))
	if err != nil {
		t.Fatalf("decode past old cap: %v", err)
	}
	if input.CollectionCounts["lessons"] != rows {
		t.Fatalf("count=%d want %d", input.CollectionCounts["lessons"], rows)
	}
}

func TestDecodeBackupValidateRejectsMalformed(t *testing.T) {
	for name, body := range map[string]string{
		"unknown field":      `{"kind":"almeaa-platform-backup","schemaVersion":1,"evil":{},"collections":{}}`,
		"duplicate field":    `{"kind":"a","kind":"b","schemaVersion":1,"collections":{}}`,
		"duplicate coll":     `{"kind":"a","schemaVersion":1,"collections":{"paths":[],"paths":[]}}`,
		"non-array coll":     `{"kind":"a","schemaVersion":1,"collections":{"paths":{}}}`,
		"fractional version": `{"kind":"a","schemaVersion":1.5,"collections":{}}`,
		"negative summary":   `{"kind":"a","schemaVersion":1,"summary":{"paths":-1},"collections":{}}`,
		"trailing data":      `{"kind":"a","schemaVersion":1,"collections":{}} {}`,
		"truncated":          `{"kind":"a","schemaVersion":1,"collections":{"paths":[{"id":"x"}`,
	} {
		if _, err := DecodeBackupValidate(strings.NewReader(body)); err == nil {
			t.Fatalf("%s: expected error", name)
		}
	}
}

func TestDecodeBackupValidateTooLarge(t *testing.T) {
	body := `{"kind":"almeaa-platform-backup","schemaVersion":1,"collections":{"paths":["` +
		strings.Repeat("x", 4096) + `"]}}`
	if _, err := decodeBackupValidate(strings.NewReader(body), 1024); !errors.Is(err, ErrBackupValidateTooLarge) {
		t.Fatalf("expected ErrBackupValidateTooLarge, got %v", err)
	}
}
