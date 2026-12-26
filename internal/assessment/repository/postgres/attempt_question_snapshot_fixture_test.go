package postgres

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// The older repository tests use minimal schemas. Run the production reader in
// those schemas too, while the full-migration tests cover its constraints.
func installAttemptQuestionReaderFixture(t *testing.T, ctx context.Context, db *pgxpool.Pool) {
	t.Helper()
	migration, err := os.ReadFile("../../../../migrations/000096_prepared_attempt_question_versions.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	const start = "CREATE FUNCTION assessment_attempt_questions("
	_, rest, ok := strings.Cut(string(migration), start)
	function, _, terminated := strings.Cut(rest, "$$;")
	if !ok || !terminated {
		t.Fatal("attempt question reader missing from migration")
	}
	if _, err = db.Exec(ctx, `CREATE TABLE assessment_attempt_question_overrides (
		attempt_id uuid, assessment_id uuid, assessment_version integer, question_id uuid, question_version integer
	);`+start+function+"$$;"); err != nil {
		t.Fatal(err)
	}
}
