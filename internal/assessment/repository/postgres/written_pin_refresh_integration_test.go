package postgres

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// A written question update must replace the legacy clipped image in
// assessments that pinned the old version, while assessment versions with
// attempts keep their pinned contract.
func TestWrittenPinRefreshMigrationPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	schema := fmt.Sprintf("written_pin_test_%d", time.Now().UnixNano())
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
	sort.Strings(files)
	for _, file := range files {
		if filepath.Base(file) == "000093_refresh_written_question_pins.up.sql" {
			continue // applied below, after seeding legacy pins
		}
		body, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(body)); e != nil {
			t.Fatalf("%s: %v", file, e)
		}
	}
	seed := `
INSERT INTO paths(id,code,name) VALUES ('10000000-0000-4000-8000-000000000001','tah','تحصيلي');
INSERT INTO subjects(id,path_id,code,name) VALUES ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','MATH','رياضيات');
INSERT INTO assets(id,object_key,public_url,mime_type,size_bytes) VALUES
 ('10000000-0000-4000-8000-000000000010','legacy/q1.png','https://example.invalid/legacy.png','image/png',10),
 ('10000000-0000-4000-8000-000000000011','questions/q1-figure.png','https://example.invalid/figure.png','image/png',10);
INSERT INTO questions(id,question_code,current_version,workflow_status,path_id,subject_id)
 VALUES ('10000000-0000-4000-8000-000000000020','TAH-MATH-Q1',2,'approved','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
INSERT INTO question_versions(question_id,version,question_type,text_content,image_asset_id,options_embedded_in_image,correct_option_index)
 VALUES ('10000000-0000-4000-8000-000000000020',1,'mcq','','10000000-0000-4000-8000-000000000010',true,0);
INSERT INTO question_versions(question_id,version,question_type,text_content,image_asset_id,options_embedded_in_image,correct_option_index,source_meta)
 VALUES ('10000000-0000-4000-8000-000000000020',2,'mcq','نص مكتوب','10000000-0000-4000-8000-000000000011',false,1,'{"writtenUpdate":{"questionNumber":1}}'::jsonb);
INSERT INTO assessments(id,assessment_code,owner_type,workflow_status,current_version,published_version,is_published)
 VALUES ('10000000-0000-4000-8000-000000000030','FRESH','platform','approved',1,1,true),
        ('10000000-0000-4000-8000-000000000031','ATTEMPTED','platform','approved',1,1,true);
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at)
 VALUES ('10000000-0000-4000-8000-000000000030',1,'جديد','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','normal','exam','published',now()),
        ('10000000-0000-4000-8000-000000000031',1,'له محاولة','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','normal','exam','published',now());
INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order,points)
 VALUES ('10000000-0000-4000-8000-000000000030',1,'10000000-0000-4000-8000-000000000020',1,1,1),
        ('10000000-0000-4000-8000-000000000031',1,'10000000-0000-4000-8000-000000000020',1,1,1);
INSERT INTO users(id,email,password_hash,name) VALUES ('10000000-0000-4000-8000-000000000040','student@example.invalid','x','طالب');
INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,attempt_number,status)
 VALUES ('10000000-0000-4000-8000-000000000031',1,'10000000-0000-4000-8000-000000000040',1,'submitted');
`
	if _, err = db.Exec(ctx, seed); err != nil {
		t.Fatal(err)
	}
	body, err := os.ReadFile("../../../../migrations/000093_refresh_written_question_pins.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(body)); err != nil {
		t.Fatal(err)
	}
	pin := func(assessment string) int {
		var v int
		if e := db.QueryRow(ctx, `SELECT question_version FROM assessment_version_questions WHERE assessment_id=$1::uuid`, assessment).Scan(&v); e != nil {
			t.Fatal(e)
		}
		return v
	}
	if got := pin("10000000-0000-4000-8000-000000000030"); got != 2 {
		t.Fatalf("fresh assessment pin = %d, want written version 2", got)
	}
	if got := pin("10000000-0000-4000-8000-000000000031"); got != 1 {
		t.Fatalf("attempted assessment pin = %d, want pinned contract 1", got)
	}
	var figure string
	if err = db.QueryRow(ctx, `SELECT image_asset_id::text FROM question_versions WHERE question_id='10000000-0000-4000-8000-000000000020' AND version=2`).Scan(&figure); err != nil {
		t.Fatal(err)
	}
	if figure != "10000000-0000-4000-8000-000000000011" {
		t.Fatalf("redrawn figure asset changed: %s", figure)
	}
}
