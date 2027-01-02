package postgres

import (
	"errors"
	"fmt"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

// Code deployed before migration 000118 must degrade explicitly, not 500.
func TestFigureSourceUnavailableOnlyForUndefinedTable(t *testing.T) {
	if !figureSourceUnavailable(&pgconn.PgError{Code: "42P01"}) {
		t.Fatal("undefined_table must be recognized")
	}
	if !figureSourceUnavailable(fmt.Errorf("query: %w", &pgconn.PgError{Code: "42P01"})) {
		t.Fatal("wrapped undefined_table must be recognized")
	}
	for _, err := range []error{nil, errors.New("boom"), &pgconn.PgError{Code: "23505"}} {
		if figureSourceUnavailable(err) {
			t.Fatalf("must not swallow %v", err)
		}
	}
}
