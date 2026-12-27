package postgres

import (
	"context"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Only called from TestPreparedQuizLiveBrowser's disposable migrated schema,
// after the authentic foundation journey has created the attempt snapshots.
func verifyFoundationBankMigrationRoundTrip(t *testing.T, ctx context.Context, db *pgxpool.Pool) {
	t.Helper()
	projection := func() (existing string, foundation, archived int, records string) {
		t.Helper()
		err := db.QueryRow(ctx, `
			SELECT COALESCE(jsonb_agg(jsonb_build_array(v.assessment_id,v.version,s.surface,
				(SELECT COALESCE(jsonb_agg(label.value ORDER BY label.ordinality),'[]'::jsonb)
				 FROM jsonb_array_elements(assessment_bank_labels(v.presentation,v.path_id,s.surface)) WITH ORDINALITY AS label(value,ordinality)
				 JOIN question_collections c ON c.id::text=label.value->>'id' AND NOT c.is_archived))
				ORDER BY v.assessment_id,v.version,s.surface)::text,'[]')
			FROM assessment_versions v CROSS JOIN (VALUES ('training'),('tests'),('mocks'),('course')) s(surface)
		`).Scan(&existing)
		if err != nil {
			t.Fatal(err)
		}
		err = db.QueryRow(ctx, `SELECT COALESCE(sum(jsonb_array_length(assessment_bank_labels(presentation,path_id,'foundation'))),0)::int FROM assessment_versions`).Scan(&foundation)
		if err != nil {
			t.Fatal(err)
		}
		err = db.QueryRow(ctx, `
			SELECT count(*)::int FROM assessment_versions v
			CROSS JOIN (VALUES ('training'),('tests'),('mocks'),('course')) s(surface)
			CROSS JOIN LATERAL jsonb_array_elements(assessment_bank_labels(v.presentation,v.path_id,s.surface)) label
			JOIN question_collections c ON c.id::text=label->>'id' AND c.is_archived
		`).Scan(&archived)
		if err != nil {
			t.Fatal(err)
		}
		err = db.QueryRow(ctx, `
			SELECT jsonb_build_object('banks',(SELECT count(*) FROM question_collections),
				'members',(SELECT count(*) FROM question_collection_members),
				'assessments',(SELECT count(*) FROM assessments),
				'placements',(SELECT count(*) FROM assessment_learning_placements),
				'attempts',(SELECT count(*) FROM assessment_attempts),
				'results',(SELECT count(*) FROM assessment_results))::text
		`).Scan(&records)
		if err != nil {
			t.Fatal(err)
		}
		return
	}
	apply := func(name string) {
		t.Helper()
		raw, err := os.ReadFile("../../../../migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(raw)); err != nil {
			t.Fatalf("apply migration %s: %v", name, err)
		}
	}
	existing, foundation, archived, records := projection()
	if foundation == 0 || archived != 0 {
		t.Fatal("foundation labels missing or archived label exposed before rollback")
	}
	apply("000107_foundation_assessment_bank_labels.down.sql")
	previous, removed, oldArchived, unchanged := projection()
	if existing != previous || removed != 0 || oldArchived == 0 || unchanged != records {
		t.Fatal("rollback changed valid labels or persisted records, or failed to restore the prior archived projection")
	}
	apply("000107_foundation_assessment_bank_labels.up.sql")
	reapplied, restored, remainingArchived, preserved := projection()
	if reapplied != existing || restored != foundation || remainingArchived != 0 || preserved != records {
		t.Fatal("reapply did not restore exact bank projection and preserve persisted records")
	}
	t.Log("foundation bank migration down/up restores projection, preserves valid surface labels and persisted bank/member/assessment/placement/attempt/result counts; archived labels restored only on down")
}
