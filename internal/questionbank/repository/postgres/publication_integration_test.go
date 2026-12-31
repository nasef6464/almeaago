package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

var errPublicationAuditProbe = errors.New("synthetic audit write failure")

type failingPublicationAudit struct{}

func (failingPublicationAudit) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error {
	return errPublicationAuditProbe
}

type pausedPublicationAudit struct {
	entered chan uint32
	release <-chan struct{}
}

func (a pausedPublicationAudit) WriteTx(ctx context.Context, tx pgx.Tx, _ operations.AuditEvent) error {
	a.entered <- tx.Conn().PgConn().PID()
	select {
	case <-a.release:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func assertRollbackSerializesWithPublication(t *testing.T, parent context.Context, db *pgxpool.Pool, down, admin, id string, version question.VersionCommand) {
	t.Helper()
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	entered, release := make(chan uint32, 1), make(chan struct{})
	writer := New(db, pausedPublicationAudit{entered: entered, release: release})
	written := make(chan error, 1)
	go func() {
		_, err := writer.AppendVersion(ctx, admin, id, 1, true, version)
		written <- err
	}()
	var writerPID uint32
	select {
	case writerPID = <-entered:
	case err := <-written:
		t.Fatalf("append ended before its audit pause: %v", err)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}

	conn, err := db.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	rollbackPID := conn.Conn().PgConn().PID()
	rolledBack := make(chan error, 1)
	go func() {
		defer conn.Release()
		_, err := conn.Exec(ctx, down)
		if err != nil {
			cleanup, stop := context.WithTimeout(context.Background(), time.Second)
			defer stop()
			_, _ = conn.Exec(cleanup, "ROLLBACK")
		}
		rolledBack <- err
	}()

	// Wait for a real conflicting lock, not a sleep-based guess. Before the
	// fix this wait happened in the taxonomy DDL, past the refusal check.
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		var blocked bool
		if err := db.QueryRow(ctx, `SELECT $1::int = ANY(pg_blocking_pids($2::int))`, int32(writerPID), int32(rollbackPID)).Scan(&blocked); err != nil {
			t.Fatal(err)
		}
		if blocked {
			break
		}
		select {
		case err := <-rolledBack:
			t.Fatalf("rollback ended before waiting on the in-flight append: %v", err)
		case <-ctx.Done():
			t.Fatalf("rollback never waited on the in-flight append: %v", ctx.Err())
		case <-ticker.C:
		}
	}
	close(release)
	if err := <-rolledBack; err == nil || !strings.Contains(err.Error(), "publication pointers") {
		t.Fatalf("rollback must refuse the pointer committed by the in-flight append: %v", err)
	}
	if err := <-written; err != nil {
		t.Fatalf("revision append must commit: %v", err)
	}
}

func openPublicationTestSchema(t *testing.T, ctx context.Context) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires a disposable PostgreSQL database")
	}
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	schema := pgx.Identifier{fmt.Sprintf("question_publication_%d", time.Now().UnixNano())}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE") })
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("find migrations: %v", err)
	}
	for _, file := range files {
		applyPublicationTestMigration(t, ctx, db, file)
	}
	return db
}

func applyPublicationTestMigration(t *testing.T, ctx context.Context, db *pgxpool.Pool, path string) {
	t.Helper()
	body, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(body)); err != nil {
		t.Fatalf("apply %s: %v", path, err)
	}
}

func TestPublishedQuestionScopeWorkflowAndRollbackPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	const (
		admin      = "00000000-0000-0000-0000-000000000001"
		path       = "00000000-0000-0000-0000-000000000002"
		subject    = "00000000-0000-0000-0000-000000000003"
		other      = "00000000-0000-0000-0000-000000000004"
		skill      = "00000000-0000-0000-0000-000000000005"
		otherSkill = "00000000-0000-0000-0000-000000000006"
	)
	_, err := db.Exec(ctx, `
	 INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-0000-0000-000000000001','published@example.invalid','Fixture Admin','test');
	 INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000002','P','Fixture Path');
	 INSERT INTO subjects(id,path_id,code,name) VALUES
	  ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','S1','Old Subject'),
	  ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000002','S2','New Subject');
	 INSERT INTO skills(id,subject_id,code,name,kind) VALUES
	  ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000003','SK','Old Skill','main'),
	  ('00000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000004','SK','New Skill','main');`)
	if err != nil {
		t.Fatal(err)
	}
	version := func(sub, linked, text, source string, key int) question.VersionCommand {
		return question.VersionCommand{PathID: path, SubjectID: sub, QuestionType: question.QuestionMCQ, TextContent: text,
			Source: source, CorrectOptionIndex: &key, Explanation: "staff only", SourceMeta: json.RawMessage(`{}`),
			AIContext: json.RawMessage(`{}`), VoiceExplanation: json.RawMessage(`{}`),
			Options:    []question.Option{{Index: 0, Text: text}, {Index: 1, Text: "other option"}},
			SkillLinks: []question.SkillLink{{SkillID: linked, RelationType: question.RelationMain}}}
	}
	v1, v2 := version(subject, skill, "fixture public original", "Fixture book one", 0), version(other, otherSkill, "fixture pending replacement", "Fixture book two", 1)
	repo := New(db, sectionAudit{})
	created, err := repo.Create(ctx, admin, question.CreateCommand{QuestionCode: "FIXTURE-PUBLISHED", OwnerType: question.OwnerPlatform,
		PathID: path, SubjectID: subject, SkillLinks: v1.SkillLinks, Version: v1})
	if err != nil {
		t.Fatal(err)
	}
	id := created.ID
	publish := func(v int, from, to question.WorkflowStatus) {
		t.Helper()
		if _, e := repo.SetWorkflow(ctx, admin, id, v, from, to, "fixture note"); e != nil {
			t.Fatal(e)
		}
	}
	assertPublished := func(v int, want question.VersionCommand) {
		t.Helper()
		row, e := repo.GetPublished(ctx, id)
		if e != nil || row.CurrentVersion != v || row.SubjectID != want.SubjectID || row.Version.TextContent != want.TextContent ||
			row.Version.CorrectOptionIndex != nil || row.Version.Explanation != "" || len(row.SkillLinks) != 1 || row.SkillLinks[0] != want.SkillLinks[0] ||
			len(row.Options) != 2 || row.Options[0].Text != want.Options[0].Text {
			t.Fatalf("published revision %d: %+v, %v", v, row, e)
		}
	}
	if _, err = repo.GetPublished(ctx, id); !errors.Is(err, question.ErrNotFound) {
		t.Fatalf("never published: %v", err)
	}
	// An otherwise unchanged draft may outlive an active taxonomy link.
	// Submission and approval must each revalidate, leaving the prior state intact.
	assertStaleSkillBlocked := func(from, to question.WorkflowStatus) {
		t.Helper()
		if _, err := db.Exec(ctx, "UPDATE skills SET status='inactive' WHERE id=$1", skill); err != nil {
			t.Fatal(err)
		}
		if _, err := repo.SetWorkflow(ctx, admin, id, 1, from, to, ""); !errors.Is(err, question.ErrInvalidTaxonomy) {
			t.Fatalf("stale skill %s -> %s: got %v, want invalid taxonomy", from, to, err)
		}
		var state question.WorkflowStatus
		if err := db.QueryRow(ctx, "SELECT workflow_status FROM questions WHERE id=$1", id).Scan(&state); err != nil || state != from {
			t.Fatalf("blocked transition changed state: %s, %v", state, err)
		}
		if _, err := db.Exec(ctx, "UPDATE skills SET status='active' WHERE id=$1", skill); err != nil {
			t.Fatal(err)
		}
	}
	assertStaleSkillBlocked(question.WorkflowDraft, question.WorkflowPendingReview)
	publish(1, question.WorkflowDraft, question.WorkflowPendingReview)
	assertStaleSkillBlocked(question.WorkflowPendingReview, question.WorkflowApproved)
	publish(1, question.WorkflowPendingReview, question.WorkflowApproved)
	bank, err := repo.SaveCollection(ctx, admin, question.Collection{PathID: path, SubjectID: subject, Name: "Published fixture bank", Color: "blue", ShowPractice: true, Rule: &question.CollectionRule{Source: v1.Source}})
	if err != nil {
		t.Fatal(err)
	}
	failing := New(db, failingPublicationAudit{})
	if _, err = failing.AppendVersion(ctx, admin, id, 1, true, v2); !errors.Is(err, errPublicationAuditProbe) {
		t.Fatalf("failed append should roll back: %v", err)
	}
	assertPublished(1, v1)
	if head, e := repo.Get(ctx, id); e != nil || head.CurrentVersion != 1 || head.WorkflowStatus != question.WorkflowApproved {
		t.Fatalf("head changed across failed append: %+v, %v", head, e)
	}
	const migration = "../../../../migrations/000094_question_publication_continuity"
	down, err := os.ReadFile(migration + ".down.sql")
	if err != nil {
		t.Fatal(err)
	}
	assertRollbackSerializesWithPublication(t, ctx, db, string(down), admin, id, v2)
	assertPublished(1, v1)
	var editorial, publishedVersion int
	var workflow question.WorkflowStatus
	if err := db.QueryRow(ctx, `SELECT current_version, published_version, workflow_status FROM questions WHERE id=$1`, id).Scan(&editorial, &publishedVersion, &workflow); err != nil || editorial != 2 || publishedVersion != 1 || workflow != question.WorkflowPendingReview {
		t.Fatalf("rollback changed the pending head or released pointer: head=%d published=%d status=%s err=%v", editorial, publishedVersion, workflow, err)
	}
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	downBody := strings.TrimSuffix(strings.TrimPrefix(strings.TrimSpace(string(down)), "BEGIN;"), "COMMIT;")
	_, downErr := tx.Exec(ctx, downBody)
	if err = tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if downErr == nil || !strings.Contains(downErr.Error(), "publication pointers") {
		t.Fatalf("down must refuse to forget the prior release: %v", downErr)
	}
	assertPublished(1, v1)
	var oldBadgeCount, draftBadgeCount int
	if err = db.QueryRow(ctx, `SELECT jsonb_array_length(self_quiz_question_bank_labels($1,1,$2,$3,'training')),
		jsonb_array_length(self_quiz_question_bank_labels($1,2,$2,$3,'training'))`, id, path, subject).Scan(&oldBadgeCount, &draftBadgeCount); err != nil || oldBadgeCount != 1 || draftBadgeCount != 0 {
		t.Fatalf("pinned source bank label: %d, draft %d, %v", oldBadgeCount, draftBadgeCount, err)
	}
	var oldMembership int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM published_question_collection_members WHERE collection_id=$1 AND question_id=$2`, bank.ID, id).Scan(&oldMembership); err != nil || oldMembership != 1 {
		t.Fatalf("published smart bank membership: %d, %v", oldMembership, err)
	}
	if got, e := repo.SearchPublicQuestions(ctx, v1.TextContent, 4); e != nil || len(got) != 1 || got[0].ID != id {
		t.Fatalf("old public title: %+v, %v", got, e)
	}
	if got, e := repo.SearchPublicQuestions(ctx, v2.TextContent, 4); e != nil || len(got) != 0 {
		t.Fatalf("pending public title: %+v, %v", got, e)
	}
	if got, e := repo.ClassroomBatch(ctx, []string{id}, subject, question.ClassroomScope{}); e != nil || len(got) != 1 || got[0].Version != 1 {
		t.Fatalf("old classroom version: %+v, %v", got, e)
	}
	if got, e := repo.ClassroomBatch(ctx, []string{id}, other, question.ClassroomScope{}); e != nil || len(got) != 0 {
		t.Fatalf("pending classroom scope: %+v, %v", got, e)
	}
	publish(2, question.WorkflowPendingReview, question.WorkflowRejected)
	assertPublished(1, v1)
	publish(2, question.WorkflowRejected, question.WorkflowPendingReview)
	if _, err = failing.SetWorkflow(ctx, admin, id, 2, question.WorkflowPendingReview, question.WorkflowApproved, ""); !errors.Is(err, errPublicationAuditProbe) {
		t.Fatalf("failed approval should roll back: %v", err)
	}
	assertPublished(1, v1)
	publish(2, question.WorkflowPendingReview, question.WorkflowApproved)
	assertPublished(2, v2)
	if err = db.QueryRow(ctx, `SELECT count(*) FROM published_question_collection_members WHERE collection_id=$1 AND question_id=$2`, bank.ID, id).Scan(&oldMembership); err != nil || oldMembership != 0 {
		t.Fatalf("published bank should follow approved source and scope: %d, %v", oldMembership, err)
	}
	applyPublicationTestMigration(t, ctx, db, migration+".down.sql")
	applyPublicationTestMigration(t, ctx, db, migration+".up.sql")
	assertPublished(2, v2)
	publish(2, question.WorkflowApproved, question.WorkflowArchived)
	if _, err = repo.GetPublished(ctx, id); !errors.Is(err, question.ErrNotFound) {
		t.Fatalf("archive should withdraw: %v", err)
	}
}
