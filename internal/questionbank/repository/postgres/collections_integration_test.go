package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestQuestionCollectionPostgresRoundTrip(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	schema := fmt.Sprintf("collection_test_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer root.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range files {
		body, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(body)); e != nil {
			t.Fatalf("%s: %v", file, e)
		}
	}
	_, err = db.Exec(ctx, `
BEGIN;
INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','path','path');
INSERT INTO subjects(id,path_id,code,name) VALUES
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','SUB1','subject'),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','SUB2','other');
INSERT INTO questions(id,path_id,subject_id,question_code) VALUES
 ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','Q1'),
 ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','Q2'),
 ('00000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','Q3');
INSERT INTO question_versions(question_id,version,question_type,text_content,source,source_year)
SELECT id,1,'mcq','سؤال','  SAMPLE ',CASE WHEN question_code='Q2' THEN 2022 ELSE 2020 END FROM questions;
COMMIT;
`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	path, subject, other, id := "00000000-0000-0000-0000-000000000003", "00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002", "00000000-0000-0000-0000-000000000004"
	c, err := repo.SaveCollection(ctx, id, question.Collection{PathID: path, SubjectID: subject, Name: "الأزرق", Color: "blue", ShowPractice: true})
	if err != nil {
		t.Fatal(err)
	}
	if err = repo.SetQuestionCollectionIDs(ctx, id, id, []string{c.ID}); err != nil {
		t.Fatal(err)
	}
	o, err := repo.SaveCollection(ctx, id, question.Collection{PathID: path, SubjectID: other, Name: "الأزرق", Color: "blue"})
	if err != nil {
		t.Fatal(err)
	}
	if err = repo.SetQuestionCollectionIDs(ctx, id, id, []string{o.ID}); !errors.Is(err, question.ErrInvalidTaxonomy) {
		t.Fatalf("cross subject: %v", err)
	}
	if n, e := repo.ChangeCollectionMembers(ctx, id, o.ID, []string{id}, true); n != 0 || !errors.Is(e, question.ErrInvalidTaxonomy) {
		t.Fatalf("bulk scope: %d %v", n, e)
	}
	if n, e := repo.ChangeCollectionMembers(ctx, id, c.ID, []string{id}, true); n != 0 || e != nil {
		t.Fatalf("bulk repeat: %d %v", n, e)
	}
	if n, e := repo.ChangeCollectionMembers(ctx, id, c.ID, []string{id}, false); n != 1 || e != nil {
		t.Fatalf("bulk remove: %d %v", n, e)
	}
	if n, e := repo.ChangeCollectionMembers(ctx, id, c.ID, []string{id}, true); n != 1 || e != nil {
		t.Fatalf("bulk add: %d %v", n, e)
	}
	c.Name = "مختارات"
	if _, err = repo.SaveCollection(ctx, id, c); err != nil {
		t.Fatal(err)
	}
	rows, err := repo.ListCollections(ctx, path, subject)
	if err != nil || len(rows) != 1 || rows[0].Name != "مختارات" || !rows[0].ShowPractice || rows[0].ShowMocks {
		t.Fatalf("list: %+v %v", rows, err)
	}
	ids, err := repo.QuestionCollectionIDs(ctx, id)
	if err != nil || len(ids) != 1 || ids[0] != c.ID {
		t.Fatalf("membership after failed replacement and rename: %v %v", ids, err)
	}
	year := 2020
	c.Rule = &question.CollectionRule{Source: "sample", Year: &year}
	if _, err = repo.SaveCollection(ctx, id, c); err != nil {
		t.Fatal(err)
	}
	if err = repo.SetQuestionCollectionIDs(ctx, id, id, nil); err != nil {
		t.Fatal(err)
	}
	matched := func(want int) {
		t.Helper()
		var n int
		if err := db.QueryRow(ctx, `SELECT count(*) FROM effective_question_collection_members WHERE collection_id=$1::uuid`, c.ID).Scan(&n); err != nil || n != want {
			t.Fatalf("effective membership got %d want %d: %v", n, want, err)
		}
	}
	matched(1) // normalized source and year must both match; other subject excluded.
	page, e := repo.List(ctx, question.ListQuery{Page: 1, Limit: 1, PathID: path, SubjectID: subject, CollectionID: c.ID})
	if e != nil || len(page.Items) != 1 || page.Items[0].ID != id || page.HasMore {
		t.Fatalf("smart rule applies before admin pagination: %+v %v", page, e)
	}

	if _, err = repo.ChangeCollectionMembers(ctx, id, c.ID, []string{id}, false); err != nil {
		t.Fatal(err)
	}
	matched(0)
	c.Rule = nil // legacy clients rename without clearing an existing rule.
	c.Name = "أحدث"
	if got, e := repo.SaveCollection(ctx, id, c); e != nil || got.Rule == nil || got.Rule.Source != "sample" {
		t.Fatalf("legacy update cleared rule: %+v %v", got, e)
	}
	if err = repo.SetQuestionCollectionIDs(ctx, id, id, nil); err != nil {
		t.Fatal(err)
	}
	matched(0) // Editing unrelated manual choices must keep the explicit exclusion.
	if _, err = repo.ChangeCollectionMembers(ctx, id, c.ID, []string{id, "00000000-0000-0000-0000-000000000005"}, true); err != nil {
		t.Fatal(err)
	}
	matched(2)
	down, e := os.ReadFile("../../../../migrations/000078_smart_question_collections.down.sql")
	if e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, string(down)); e == nil {
		t.Fatal("downgrade discarded a saved rule")
	}
	c.Rule = &question.CollectionRule{}
	if _, err = repo.SaveCollection(ctx, id, c); err != nil {
		t.Fatal(err)
	}
	if _, e = db.Exec(ctx, string(down)); e != nil {
		t.Fatal(e)
	}

}
