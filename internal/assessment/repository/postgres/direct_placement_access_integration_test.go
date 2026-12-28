package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestDirectPlacementAccessContextsPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("use disposable local PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec(ctx, `
CREATE TEMP TABLE paths(id uuid,parent_path_id uuid,status text,presentation jsonb);
CREATE TEMP TABLE subjects(id uuid,path_id uuid,status text,presentation jsonb,level_id uuid);
CREATE TEMP TABLE levels(id uuid,path_id uuid,status text,presentation jsonb);
CREATE TEMP TABLE assessments(id uuid,published_version int,workflow_status text,is_published bool,is_visible bool);
CREATE TEMP TABLE assessment_versions(assessment_id uuid,version int,assessment_kind text,access_type text,normal_mode text);
CREATE TEMP TABLE assessment_learning_placements(id uuid,assessment_id uuid,assessment_version int,slot text,access_type text,path_id uuid,subject_id uuid,course_id uuid,is_visible bool,sort_order int);
INSERT INTO paths VALUES ('00000000-0000-0000-0000-000000000001',NULL,'active','{}');
INSERT INTO subjects VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','active','{}',NULL);
INSERT INTO assessments VALUES ('00000000-0000-0000-0000-000000000003',2,'approved',true,true);
INSERT INTO assessment_versions VALUES ('00000000-0000-0000-0000-000000000003',1,'normal','free','practice'),('00000000-0000-0000-0000-000000000003',2,'normal','free','exam');
ALTER TABLE assessment_versions ADD COLUMN mock_category text, ADD COLUMN path_id uuid, ADD COLUMN subject_id uuid;
ALTER TABLE assessments ADD COLUMN owner_type text DEFAULT 'platform', ADD COLUMN school_draft_school_id uuid;

INSERT INTO assessment_learning_placements VALUES
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000003',1,'training','free','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',NULL,true,1),
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000003',2,'tests','package','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',NULL,true,2),
 ('00000000-0000-0000-0000-000000000013','00000000-0000-0000-0000-000000000003',2,'training','free','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',NULL,false,3),
 ('00000000-0000-0000-0000-000000000015','00000000-0000-0000-0000-000000000003',2,'training','free','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',NULL,true,5),
 ('00000000-0000-0000-0000-000000000014','00000000-0000-0000-0000-000000000003',2,'course','free','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',NULL,true,4);`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, nil)
	const id = "00000000-0000-0000-0000-000000000003"
	has, scopes, err := repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 1 || scopes[0].PlacementID != "00000000-0000-0000-0000-000000000012" {
		t.Fatalf("unexpected current visible scopes: has=%v scopes=%+v err=%v", has, scopes, err)
	}
	if _, err := db.Exec(ctx, `UPDATE assessment_learning_placements SET access_type='inherit' WHERE id='00000000-0000-0000-0000-000000000012'; UPDATE subjects SET presentation='{"settings":{"lockTestsForNonSubscribers":true}}'`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 1 || scopes[0].PlacementAccess != "package" {
		t.Fatalf("direct inherited lock: %+v %v", scopes, err)
	}
	if _, err := db.Exec(ctx, `UPDATE assessment_learning_placements SET access_type='free' WHERE id='00000000-0000-0000-0000-000000000012'`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 1 || scopes[0].PlacementAccess != "free" {
		t.Fatalf("explicit free direct placement: %+v %v", scopes, err)
	}
	if _, err = db.Exec(ctx, `UPDATE paths SET presentation='{"isVisible":false}'`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 0 {
		t.Fatalf("hidden path granted access: has=%v scopes=%+v err=%v", has, scopes, err)
	}
	if _, err = db.Exec(ctx, `DELETE FROM assessment_learning_placements`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || has || len(scopes) != 0 {
		t.Fatalf("standalone assessment: has=%v scopes=%+v err=%v", has, scopes, err)
	}
	// Specialized material mocks require a visible current placement; an
	// assessment's nominal free base never exposes an unplaced mock by ID.
	if _, err = db.Exec(ctx, `UPDATE paths SET presentation='{}'; UPDATE assessment_versions SET assessment_kind='mock',normal_mode='',mock_category='specialized',path_id='00000000-0000-0000-0000-000000000001',subject_id='00000000-0000-0000-0000-000000000002' WHERE version=2;`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 0 {
		t.Fatalf("unplaced subject mock may fall back to free base: has=%v scopes=%+v err=%v", has, scopes, err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO assessment_learning_placements VALUES ('00000000-0000-0000-0000-000000000016','00000000-0000-0000-0000-000000000003',2,'tests','inherit','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',NULL,true,1)`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 1 || scopes[0].PlacementAccess != "package" {
		t.Fatalf("subject mock exact inherited lock: has=%v scopes=%+v err=%v", has, scopes, err)
	}
	if _, err = db.Exec(ctx, `UPDATE assessment_learning_placements SET is_visible=false`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 0 {
		t.Fatalf("hidden subject mock granted access: has=%v scopes=%+v err=%v", has, scopes, err)
	}

	if _, err = db.Exec(ctx, `UPDATE assessment_learning_placements SET is_visible=true,access_type='free'; UPDATE assessments SET owner_type='school'`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 0 {
		t.Fatalf("school specialized mock escaped its tenant: has=%v scopes=%+v err=%v", has, scopes, err)
	}
	if _, err = db.Exec(ctx, `UPDATE assessments SET owner_type='platform',school_draft_school_id='00000000-0000-0000-0000-000000000020'`); err != nil {
		t.Fatal(err)
	}
	has, scopes, err = repo.DirectPlacementAccessContexts(ctx, id)
	if err != nil || !has || len(scopes) != 0 {
		t.Fatalf("school draft specialized mock escaped its tenant: has=%v scopes=%+v err=%v", has, scopes, err)
	}

}
