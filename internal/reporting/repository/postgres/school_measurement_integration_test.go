package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func TestSchoolMeasurementCountsPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for isolated PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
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
	for _, table := range []string{"users", "user_roles", "schools", "school_memberships", "classes", "class_memberships",
		"assessments", "assessment_versions", "assessment_assignments", "assessment_assignment_users", "assessment_assignment_classes",
		"assessment_attempts", "assessment_results"} {
		if _, err := db.Exec(ctx, "CREATE TEMP TABLE "+table+" AS SELECT * FROM public."+table+" WITH NO DATA"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(ctx, `
		CREATE FUNCTION pg_temp.fixture_id(n int) RETURNS uuid LANGUAGE SQL
		  AS $$ SELECT ('10000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid $$;
		INSERT INTO users(id,status) SELECT pg_temp.fixture_id(n), CASE WHEN n=6 THEN 'suspended' ELSE 'active' END
		  FROM generate_series(1,7) n;
		INSERT INTO user_roles(user_id,role) SELECT id,CASE WHEN id=pg_temp.fixture_id(7) THEN 'admin' ELSE 'student' END FROM users;
		INSERT INTO schools(id,status) VALUES (pg_temp.fixture_id(20),'active'),(pg_temp.fixture_id(21),'active');
		INSERT INTO school_memberships(school_id,user_id,role,status)
		  SELECT pg_temp.fixture_id(CASE WHEN n=5 THEN 21 ELSE 20 END),pg_temp.fixture_id(n),'student','active'
		  FROM generate_series(1,6) n;
		INSERT INTO classes(id,school_id,status) VALUES (pg_temp.fixture_id(30),pg_temp.fixture_id(20),'active');
		INSERT INTO class_memberships(class_id,user_id,status) VALUES (pg_temp.fixture_id(30),pg_temp.fixture_id(1),'active');
		INSERT INTO assessments(id,owner_type,owner_school_id,workflow_status,is_published,is_visible)
		  VALUES (pg_temp.fixture_id(40),'school',pg_temp.fixture_id(20),'approved',true,true),
		         (pg_temp.fixture_id(41),'platform',NULL,'approved',true,true);
		INSERT INTO assessment_versions(assessment_id,version,version_status,assessment_kind,normal_mode,published_at)
		  SELECT id,1,'published','normal','exam',now()-interval '2 hours' FROM assessments;
		INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,status,targets_entire_school,created_at,opens_at)
		  SELECT pg_temp.fixture_id(n),pg_temp.fixture_id(exam),1,pg_temp.fixture_id(20),'active',whole_school,
		         now()-interval '2 hours',opening
		  FROM (VALUES (50,40,true,NULL::timestamptz),(51,40,false,NULL),(52,40,true,now()+interval '1 hour'),
		               (53,41,true,NULL)) AS fixture(n,exam,whole_school,opening);
		INSERT INTO assessment_assignment_classes(assignment_id,class_id) VALUES (pg_temp.fixture_id(51),pg_temp.fixture_id(30));
		INSERT INTO assessment_assignment_users(assignment_id,user_id) VALUES
		  (pg_temp.fixture_id(51),pg_temp.fixture_id(1)),(pg_temp.fixture_id(51),pg_temp.fixture_id(5));
		INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,status,started_at,submitted_at)
		  SELECT pg_temp.fixture_id(n),pg_temp.fixture_id(exam),1,pg_temp.fixture_id(student),pg_temp.fixture_id(assignment),
		         'submitted',now()-interval '1 hour',now()-interval '30 minutes'
		  FROM (VALUES (60,40,1,50),(61,40,1,51),(62,40,2,50),(63,40,3,51),
		               (64,40,4,50),(65,41,3,53),(66,40,3,52)) AS fixture(n,exam,student,assignment);
		INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,correct_answers,wrong_answers,finalized_at)
		  SELECT id,assessment_id,assessment_version,student_id,0,
		         CASE WHEN id=pg_temp.fixture_id(62) THEN 0 ELSE 1 END,submitted_at
		  FROM assessment_attempts;
	`); err != nil {
		t.Fatal(err)
	}
	repo := NewReportRepository(db)
	snapshot := time.Now().UTC()
	const admin = "10000000-0000-0000-0000-000000000007"
	out, err := repo.SchoolMeasurementCounts(ctx, admin, snapshot)
	if err != nil || out.Targeted != 4 || out.Measured != 2 {
		t.Fatalf("deduplicated school cohort: %+v, %v", out, err)
	}
	if _, err := db.Exec(ctx, "UPDATE school_memberships SET status='inactive' WHERE user_id=pg_temp.fixture_id(4)"); err != nil {
		t.Fatal(err)
	}
	out, err = repo.SchoolMeasurementCounts(ctx, admin, snapshot)
	if err != nil || out.Targeted != 3 || out.Measured != 1 {
		t.Fatalf("departed learner remained in current school cohort: %+v, %v", out, err)
	}
	if _, err := db.Exec(ctx, "DELETE FROM user_roles WHERE user_id=pg_temp.fixture_id(7)"); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.SchoolMeasurementCounts(ctx, admin, snapshot); !errors.Is(err, reporting.ErrForbidden) {
		t.Fatalf("revoked admin role returned %v", err)
	}
}
