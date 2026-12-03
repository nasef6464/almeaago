package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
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
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec(ctx, `CREATE TABLE subjects(id uuid PRIMARY KEY,path_id uuid NOT NULL);
 CREATE TABLE questions(id uuid PRIMARY KEY,path_id uuid,subject_id uuid);
 INSERT INTO subjects VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003'),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003');
 INSERT INTO questions VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001');`)
	if err != nil {
		t.Fatal(err)
	}
	migration := func(direction string) {
		body, e := os.ReadFile("../../../../migrations/000075_question_collections." + direction + ".sql")
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(body)); e != nil {
			t.Fatal(e)
		}
	}
	migration("up")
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
	migration("down")
	migration("up")
}
