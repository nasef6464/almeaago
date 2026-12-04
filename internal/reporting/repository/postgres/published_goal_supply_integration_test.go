package postgres

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func TestPublishedGoalSupplyPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable migrated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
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
	for _, table := range []string{"users", "user_roles", "paths", "subjects", "skills", "readiness_goal_versions",
		"readiness_goal_skills", "readiness_goal_question_families", "question_version_taxonomy",
		"question_version_taxonomy_skills", "questions", "question_skill_links", "levels",
		"foundation_topics", "topic_skill_links", "topic_lessons", "lessons", "topic_library_items", "library_items",
		"assessments", "assessment_versions", "assessment_learning_placements", "assessment_version_questions"} {
		if _, err := db.Exec(ctx, "CREATE TEMP TABLE "+table+" AS SELECT * FROM public."+table+" WITH NO DATA"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(ctx, `
		CREATE FUNCTION pg_temp.supply_id(n int) RETURNS uuid LANGUAGE SQL
		  AS $$ SELECT ('75000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid $$;
		INSERT INTO users(id,status) VALUES (pg_temp.supply_id(1),'active'),(pg_temp.supply_id(2),'active');
		INSERT INTO user_roles(user_id,role) VALUES (pg_temp.supply_id(1),'admin'),(pg_temp.supply_id(2),'student');
		INSERT INTO paths(id,name,status,presentation) VALUES (pg_temp.supply_id(3),'Quantitative','active','{}');
		INSERT INTO subjects(id,name,path_id,status,presentation) VALUES (pg_temp.supply_id(4),'Geometry',pg_temp.supply_id(3),'active','{}');
		INSERT INTO skills(id,name) VALUES (pg_temp.supply_id(5),'Triangle area'),(pg_temp.supply_id(6),'Special triangles');
		INSERT INTO readiness_goal_versions(goal_id,version,path_id,minimum_evidence,require_reviewed_families,published_at)
		SELECT pg_temp.supply_id(7),version,pg_temp.supply_id(3),2,version<>'v2',published_at
		FROM (VALUES ('v1','2026-11-01'::timestamptz),('v2','2026-11-02'),('draft',NULL),('future','2027-01-01')) v(version,published_at);
		INSERT INTO readiness_goal_skills(goal_id,version,subject_id,skill_id,parent_skill_id)
		SELECT g.goal_id,g.version,pg_temp.supply_id(4),pg_temp.supply_id(n),pg_temp.supply_id(8)
		FROM readiness_goal_versions g CROSS JOIN generate_series(5,6) n;
		INSERT INTO readiness_goal_question_families(goal_id,version,question_id,question_version,family_id)
		SELECT pg_temp.supply_id(7),'v1',pg_temp.supply_id(q),1,pg_temp.supply_id(f)
		FROM (VALUES (10,21),(11,20),(12,20),(13,22),(14,23)) ids(q,f);
		INSERT INTO questions(id,current_version,path_id,subject_id)
		SELECT pg_temp.supply_id(n),CASE WHEN n=10 THEN 2 ELSE 1 END,pg_temp.supply_id(3),pg_temp.supply_id(4)
		FROM generate_series(10,14) n;
		INSERT INTO question_skill_links(question_id,skill_id)
		SELECT pg_temp.supply_id(q),pg_temp.supply_id(s)
		FROM (VALUES (10,6),(11,5),(12,5),(13,5),(13,6),(14,5)) links(q,s);
		UPDATE questions SET path_id=pg_temp.supply_id(99) WHERE id=pg_temp.supply_id(14);
		INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id)
		VALUES (pg_temp.supply_id(10),1,pg_temp.supply_id(3),pg_temp.supply_id(4));
		INSERT INTO question_version_taxonomy_skills(question_id,question_version,skill_id)
		VALUES (pg_temp.supply_id(10),1,pg_temp.supply_id(5)),(pg_temp.supply_id(10),1,pg_temp.supply_id(8));
		INSERT INTO foundation_topics(id,path_id,subject_id,parent_topic_id,status,is_visible)
		SELECT pg_temp.supply_id(n),pg_temp.supply_id(3),pg_temp.supply_id(4),NULLIF(pg_temp.supply_id(parent),pg_temp.supply_id(0)),'active',visible
		FROM (VALUES (30,0,true),(31,0,false),(32,31,true),(33,0,true)) fixture(n,parent,visible);
		INSERT INTO topic_skill_links(topic_id,skill_id)
		VALUES (pg_temp.supply_id(30),pg_temp.supply_id(5)),(pg_temp.supply_id(32),pg_temp.supply_id(6)),
		       (pg_temp.supply_id(33),pg_temp.supply_id(6));
		INSERT INTO lessons(id,path_id,subject_id,workflow_status,is_visible)
		SELECT pg_temp.supply_id(n),pg_temp.supply_id(3),pg_temp.supply_id(4),status,true
		FROM (VALUES (40,'approved'),(41,'draft')) fixture(n,status);
		INSERT INTO topic_lessons(topic_id,lesson_id)
		SELECT pg_temp.supply_id(topic),pg_temp.supply_id(lesson) FROM (VALUES (30,40),(32,40),(33,41)) fixture(topic,lesson);
		INSERT INTO assessments(id,owner_type,workflow_status,is_published,is_visible,published_version)
		VALUES (pg_temp.supply_id(50),'platform','approved',true,true,2);
		INSERT INTO assessment_versions(assessment_id,version,path_id,subject_id,assessment_kind,normal_mode,access_type,version_status,published_at)
		SELECT pg_temp.supply_id(50),v,pg_temp.supply_id(3),pg_temp.supply_id(4),'normal','practice','private',
		       CASE v WHEN 1 THEN 'superseded' WHEN 2 THEN 'published' ELSE 'draft' END,'2026-11-01'
		FROM generate_series(1,3) v;
		INSERT INTO assessment_learning_placements(assessment_id,assessment_version,slot,path_id,subject_id,is_visible,access_type)
		SELECT pg_temp.supply_id(50),v,'training',pg_temp.supply_id(3),pg_temp.supply_id(4),true,'free'
		FROM (VALUES (1),(3)) versions(v);
		INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version)
		VALUES (pg_temp.supply_id(50),1,pg_temp.supply_id(10),1),(pg_temp.supply_id(50),3,pg_temp.supply_id(10),2);
	`); err != nil {
		t.Fatal(err)
	}
	var definition string
	if err := db.QueryRow(ctx, "SELECT pg_get_viewdef('public.readiness_question_version_skills'::regclass, true)").Scan(&definition); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, "CREATE TEMP VIEW readiness_question_version_skills AS "+strings.ReplaceAll(definition, "public.", "")); err != nil {
		t.Fatal(err)
	}
	repo := NewReportRepository(db)
	asOf := time.Date(2026, 12, 4, 0, 0, 0, 0, time.UTC)
	const admin = "75000000-0000-0000-0000-000000000001"
	page, err := repo.PublishedGoalSupply(ctx, admin, asOf, 0, 3)
	if err != nil || len(page) != 3 || page[0].Version != "v2" || page[0].MinimumReviewedFamilies != nil ||
		page[2].Version != "v1" || page[2].SkillName != "Triangle area" || page[2].ReviewedFamilies != 2 ||
		page[2].MinimumReviewedFamilies == nil || *page[2].MinimumReviewedFamilies != 2 {
		t.Fatalf("unexpected published inventory: %+v, %v", page, err)
	}
	page, err = repo.PublishedGoalSupply(ctx, admin, asOf, 3, 2)
	if err != nil || len(page) != 1 || page[0].SkillName != "Special triangles" || page[0].ReviewedFamilies != 0 {
		t.Fatalf("zero-supply skill or pagination lost: %+v, %v", page, err)
	}
	if !supplyFlags(page[0].Content, false, false) {
		t.Fatalf("hidden-parent, draft lesson and draft assessment must not fill the gap: %+v", page[0].Content)
	}
	page, err = repo.PublishedGoalSupply(ctx, admin, asOf, 0, 4)
	if err != nil || len(page) != 4 || !supplyFlags(page[2].Content, true, true) {
		t.Fatalf("visible topic and previously published practice with a placement override should count: %+v, %v", page, err)
	}
	if _, err := db.Exec(ctx, "UPDATE assessment_learning_placements SET access_type='inherit' WHERE assessment_version=1"); err != nil {
		t.Fatal(err)
	}
	page, err = repo.PublishedGoalSupply(ctx, admin, asOf, 2, 1)
	if err != nil || len(page) != 1 || !supplyFlags(page[0].Content, true, false) {
		t.Fatalf("an inherited private practice must not fill the visible training gap: %+v, %v", page, err)
	}
	if _, err := db.Exec(ctx, "UPDATE paths SET presentation=jsonb_build_object('isVisible',false)"); err != nil {
		t.Fatal(err)
	}
	page, err = repo.PublishedGoalSupply(ctx, admin, asOf, 0, 1)
	if err != nil || len(page) != 1 || page[0].Content.Status != "hidden" ||
		page[0].Content.HasFoundation != nil || page[0].Content.HasTraining != nil {
		t.Fatalf("hidden scope should suppress both flags: %+v, %v", page, err)
	}
	if _, err := repo.PublishedGoalSupply(ctx, "75000000-0000-0000-0000-000000000002", asOf, 0, 1); !errors.Is(err, reporting.ErrForbidden) {
		t.Fatalf("student should be denied: %v", err)
	}
	if _, err := db.Exec(ctx, "DELETE FROM user_roles WHERE role='admin'"); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.PublishedGoalSupply(ctx, admin, asOf, 0, 1); !errors.Is(err, reporting.ErrForbidden) {
		t.Fatalf("revoked admin should be denied: %v", err)
	}
}

func supplyFlags(content reporting.PublishedGoalContentSupply, foundation, training bool) bool {
	return content.Status == "visible" && content.HasFoundation != nil && *content.HasFoundation == foundation &&
		content.HasTraining != nil && *content.HasTraining == training
}
