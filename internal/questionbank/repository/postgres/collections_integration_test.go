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
	// Exercise a full filter larger than one UI page and the explicit bulk limit.
	if _, err = db.Exec(ctx, `
  WITH inserted AS (
    INSERT INTO questions(path_id,subject_id,question_code)
    SELECT $1::uuid,$2::uuid,'filter-'||x FROM generate_series(1,137) x
    RETURNING id
  )
  INSERT INTO question_versions(question_id,version,question_type,text_content,source_year)
  SELECT id,1,'mcq','filter question',2019 FROM inserted
  `, path, subject); err != nil {
		t.Fatal(err)
	}
	filterYear := 2019
	filters := question.ListQuery{PathID: path, SubjectID: subject, Year: &filterYear, Page: 6, Limit: 1}
	preview, e := repo.ChangeMatchingCollectionMembers(ctx, id, c.ID, filters, true, nil)
	if e != nil || preview.Matched != 137 || preview.Changed != 0 || preview.Token == "" {
		t.Fatalf("unpaginated read-only preview: %+v %v", preview, e)
	}
	matched(2)
	if _, e = repo.ChangeMatchingCollectionMembers(ctx, id, c.ID, filters, false, &preview.Token); !errors.Is(e, question.ErrCollectionPreviewChanged) {
		t.Fatalf("changed operation: %v", e)
	}
	if _, e = repo.ChangeMatchingCollectionMembers(ctx, id, o.ID, filters, true, &preview.Token); !errors.Is(e, question.ErrNotFound) {
		t.Fatalf("cross-scope apply: %v", e)
	}
	if _, err = db.Exec(ctx, `UPDATE question_versions v SET source_year=2021 FROM questions q WHERE q.id=v.question_id AND q.question_code='filter-1'`); err != nil {
		t.Fatal(err)
	}
	if _, e = repo.ChangeMatchingCollectionMembers(ctx, id, c.ID, filters, true, &preview.Token); !errors.Is(e, question.ErrCollectionPreviewChanged) {
		t.Fatalf("stale filter confirmed: %v", e)
	}
	matched(2)
	preview, e = repo.ChangeMatchingCollectionMembers(ctx, id, c.ID, filters, true, nil)
	if e != nil || preview.Matched != 136 {
		t.Fatalf("refresh: %+v %v", preview, e)
	}
	applied, e := repo.ChangeMatchingCollectionMembers(ctx, id, c.ID, filters, true, &preview.Token)
	if e != nil || applied.Matched != 136 || applied.Changed != 136 {
		t.Fatalf("apply all matching: %+v %v", applied, e)
	}
	matched(138)

	// Q1b: description/order/archive and a distinct count from effective membership.
	c.Description = "بنك اختبار الحياة"
	c.SortOrder = 7
	c.DescriptionSet = true
	c.SortOrderSet = true
	saved, e := repo.SaveCollection(ctx, id, c)
	if e != nil || saved.Description != c.Description || saved.SortOrder != 7 || saved.QuestionCount != 138 {
		t.Fatalf("lifecycle save: %+v %v", saved, e)
	}
	legacy := saved
	legacy.Description = ""
	legacy.SortOrder = 0
	legacy.DescriptionSet = false
	legacy.SortOrderSet = false
	legacy.IsArchivedSet = false
	legacy.Name = "أحدث بعد الإحياء"
	got, e := repo.SaveCollection(ctx, id, legacy)
	if e != nil || got.Description != c.Description || got.SortOrder != 7 || got.QuestionCount != 138 {
		t.Fatalf("legacy lifecycle update must preserve description/order: %+v %v", got, e)
	}
	rows, e = repo.ListCollections(ctx, path, subject)
	if e != nil || len(rows) != 1 || rows[0].QuestionCount != 138 || rows[0].Description != c.Description || rows[0].SortOrder != 7 {
		t.Fatalf("lifecycle list: %+v %v", rows, e)
	}
	catalog, e := repo.CollectionCatalog(ctx, path, subject, "training")
	if e != nil || len(catalog) != 1 || catalog[0].ID != c.ID {
		t.Fatalf("active bank must stay in catalog: %+v %v", catalog, e)
	}
	got.IsArchived = true
	got.IsArchivedSet = true
	archived, e := repo.SaveCollection(ctx, id, got)
	if e != nil || !archived.IsArchived || archived.QuestionCount != 0 {
		t.Fatalf("archive save: %+v %v", archived, e)
	}
	matched(0)
	if catalog, e = repo.CollectionCatalog(ctx, path, subject, "training"); e != nil || len(catalog) != 0 {
		t.Fatalf("archived bank leaked into catalog: %+v %v", catalog, e)
	}
	rows, e = repo.ListCollections(ctx, path, subject)
	if e != nil || len(rows) != 1 || !rows[0].IsArchived || rows[0].QuestionCount != 0 {
		t.Fatalf("archived bank must remain visible to admin list: %+v %v", rows, e)
	}
	got.IsArchived = false
	restored, e := repo.SaveCollection(ctx, id, got)
	if e != nil || restored.IsArchived || restored.QuestionCount != 138 {
		t.Fatalf("restore bank: %+v %v", restored, e)
	}
	matched(138)

	// Down/up must restore the lifecycle columns and archived-aware effective view.
	for _, name := range []string{
		"000094_question_publication_continuity.down.sql",
		"000092_question_collection_lifecycle.down.sql", "000092_question_collection_lifecycle.up.sql",
		"000094_question_publication_continuity.up.sql",
	} {
		delta, readErr := os.ReadFile("../../../../migrations/" + name)
		if readErr != nil {
			t.Fatal(readErr)
		}
		if _, e = db.Exec(ctx, string(delta)); e != nil {
			t.Fatalf("migration %s: %v", name, e)
		}
	}
	matched(138)

	// Empty and excessive results are previewable but never confirmable.
	filterYear = 1900
	empty, e := repo.ChangeMatchingCollectionMembers(ctx, id, c.ID, filters, true, nil)
	if e != nil || empty.Matched != 0 || empty.Token != "" {
		t.Fatalf("empty preview: %+v %v", empty, e)
	}
	if _, err = db.Exec(ctx, `
  WITH inserted AS (
    INSERT INTO questions(path_id,subject_id,question_code)
    SELECT $1::uuid,$2::uuid,'over-'||x FROM generate_series(1,5001) x
    RETURNING id
  )
  INSERT INTO question_versions(question_id,version,question_type,text_content,source_year)
  SELECT id,1,'mcq','over limit',1900 FROM inserted
  `, path, subject); err != nil {
		t.Fatal(err)
	}
	over, e := repo.ChangeMatchingCollectionMembers(ctx, id, c.ID, filters, true, nil)
	if e != nil || over.Matched != 5001 || over.Token != "" {
		t.Fatalf("limit preview: %+v %v", over, e)
	}
	if _, e = repo.ChangeMatchingCollectionMembers(ctx, id, c.ID, filters, true, &preview.Token); !errors.Is(e, question.ErrCollectionPreviewChanged) {
		t.Fatalf("limit apply: %v", e)
	}
	matched(138)

	for _, name := range []string{"000094_question_publication_continuity.down.sql", "000092_question_collection_lifecycle.down.sql"} {
		applyPublicationTestMigration(t, ctx, db, "../../../../migrations/"+name)
	}
	down, e := os.ReadFile("../../../../migrations/000078_smart_question_collections.down.sql")
	if e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, string(down)); e == nil {
		t.Fatal("downgrade discarded a saved rule")
	}
	// At 078 the latest application cannot save removed lifecycle fields.
	if _, err = db.Exec(ctx, `UPDATE question_collections SET rule_source='',rule_year=NULL WHERE id=$1`, c.ID); err != nil {
		t.Fatal(err)
	}
	if _, e = db.Exec(ctx, string(down)); e != nil {
		t.Fatal(e)
	}

}

func TestQuestionMediaFilterComposesWithBankAndPagination(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "localhost" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("requires a loopback PostgreSQL target")
	}
	root, err := pgxpool.NewWithConfig(ctx, cfg.Copy())
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	schema := fmt.Sprintf("media_filter_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer root.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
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
	const (
		pathID    = "00000000-0000-0000-0000-000000000001"
		subjectID = "00000000-0000-0000-0000-000000000002"
		bankID    = "00000000-0000-0000-0000-000000000004"
	)
	_, err = db.Exec(ctx, `
INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000001','P','Path');
INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','S','Subject');
INSERT INTO assets(id,object_key,public_url,mime_type,size_bytes,sha256,status)
VALUES ('00000000-0000-0000-0000-000000000003','test.webp','https://example.test/test.webp','image/webp',42,repeat('a',64),'active');
INSERT INTO question_collections(id,path_id,subject_id,name,color)
VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','Blue','blue');
INSERT INTO questions(path_id,subject_id,question_code,updated_at,workflow_status)
SELECT '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',code,now()-idx*interval '1 day',status
FROM (VALUES ('TEXT',0,'approved'),('OUTSIDE',1,'approved'),('ASSET',2,'approved'),('LEGACY',3,'approved'),('TRIMMED',4,'approved'),('DRAFT',5,'draft'),('PENDING-BANK',6,'pending_review'),('PENDING-OUTSIDE',7,'pending_review'),('PENDING-TEXT',8,'pending_review')) x(code,idx,status);
INSERT INTO question_versions(question_id,version,question_type,text_content,image_asset_id,difficulty)
SELECT id,1,'mcq',CASE question_code WHEN 'LEGACY' THEN '![شرح [1]](https://example.test/legacy.png)' WHEN 'TRIMMED' THEN E'\nhttps://example.test/legacy.webp\t' ELSE 'سؤال' END,
 CASE WHEN question_code IN ('ASSET','OUTSIDE','DRAFT','PENDING-BANK','PENDING-OUTSIDE') THEN '00000000-0000-0000-0000-000000000003'::uuid END,'medium'
FROM questions;
INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id)
SELECT '00000000-0000-0000-0000-000000000004',id,path_id,subject_id FROM questions WHERE question_code NOT IN ('OUTSIDE','PENDING-OUTSIDE');
`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	media := true
	query := question.ListQuery{Page: 1, Limit: 1, PathID: pathID, SubjectID: subjectID, CollectionID: bankID, WithImage: &media, WorkflowStatus: question.WorkflowApproved, Difficulty: "Medium"}
	wantPage := func(code string, hasImage, hasMore bool) {
		t.Helper()
		got, e := repo.List(ctx, query)
		if e != nil || len(got.Items) != 1 || got.Items[0].QuestionCode != code || got.Items[0].HasImage != hasImage || got.HasMore != hasMore {
			t.Fatalf("wanted %s image=%t more=%t, got %+v err=%v", code, hasImage, hasMore, got, e)
		}
	}
	wantPage("ASSET", true, true)
	query.Page = 2
	wantPage("LEGACY", true, true)
	query.Page = 3
	wantPage("TRIMMED", true, false)
	coverage, err := repo.Coverage(ctx, question.CoverageQuery{ListQuery: query, SkillPage: 1, SkillLimit: 20})
	if err != nil || coverage.QuestionsTotal != 3 || coverage.PendingReview != 0 || coverage.PendingReviewInScope != 1 {
		t.Fatalf("filtered coverage: %+v %v", coverage, err)
	}
	media = false
	query.Page = 1
	wantPage("TEXT", false, false)
	coverage, err = repo.Coverage(ctx, question.CoverageQuery{ListQuery: query, SkillPage: 1, SkillLimit: 20})
	if err != nil || coverage.QuestionsTotal != 1 || coverage.PendingReview != 0 || coverage.PendingReviewInScope != 1 {
		t.Fatalf("text-only scoped pending count: %+v %v", coverage, err)
	}
	query.WorkflowStatus = question.WorkflowPendingReview
	wantPage("PENDING-TEXT", false, false)
	coverage, err = repo.Coverage(ctx, question.CoverageQuery{ListQuery: query, SkillPage: 1, SkillLimit: 20})
	if err != nil || coverage.QuestionsTotal != 1 || coverage.PendingReview != 1 || coverage.PendingReviewInScope != 1 {
		t.Fatalf("pending-only exact coverage: %+v %v", coverage, err)
	}
	query.Search = "OUTSIDE"
	coverage, err = repo.Coverage(ctx, question.CoverageQuery{ListQuery: query, SkillPage: 1, SkillLimit: 20})
	if err != nil || coverage.QuestionsTotal != 0 || coverage.PendingReviewInScope != 0 {
		t.Fatalf("unmatched bank search leaked pending count: %+v %v", coverage, err)
	}
}
