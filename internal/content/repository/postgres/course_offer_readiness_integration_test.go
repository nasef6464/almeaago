package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestCourseReadyForApprovalAndOfferProjectionPostgres(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("isolated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	for _, sql := range []string{
		`CREATE TEMP TABLE paths(id uuid PRIMARY KEY,parent_path_id uuid,status text,is_visible boolean,presentation jsonb DEFAULT '{}'::jsonb)`,
		`CREATE TEMP TABLE subjects(id uuid PRIMARY KEY,path_id uuid,level_id uuid,status text,is_visible boolean,presentation jsonb DEFAULT '{}'::jsonb)`,
		`CREATE TEMP TABLE levels(id uuid PRIMARY KEY,path_id uuid,status text,presentation jsonb DEFAULT '{}'::jsonb)`,
		`CREATE TEMP TABLE assets(id uuid PRIMARY KEY,status text)`,
		`CREATE TEMP TABLE courses(id uuid PRIMARY KEY,path_id uuid,subject_id uuid,title text,description text,instructor_name text,duration_minutes int,level text,owner_type text,owner_user_id uuid,owner_school_id uuid,created_by uuid,assigned_teacher_id uuid,workflow_status text,approved_by uuid,approved_at timestamptz,reviewer_notes text,revenue_share_percentage double precision,is_visible boolean,is_published boolean,published_by uuid,published_at timestamptz,drip_content_enabled boolean,certificate_enabled boolean,thumbnail_asset_id uuid,presentation jsonb,revision int,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`,
		`CREATE TEMP TABLE course_skill_links(course_id uuid,skill_id uuid)`,
		`CREATE TEMP TABLE course_modules(id uuid PRIMARY KEY,course_id uuid,title text,description text,sort_order int,status text)`,
		`CREATE TEMP TABLE lessons(id uuid PRIMARY KEY,path_id uuid,subject_id uuid,title text,description text,lesson_type text,duration_seconds int,is_locked boolean DEFAULT false,workflow_status text,is_visible boolean,presentation jsonb DEFAULT '{}'::jsonb)`,
		`CREATE TEMP TABLE course_lessons(module_id uuid,lesson_id uuid,is_preview boolean,sort_order int)`,
		`CREATE TEMP TABLE commerce_products(id uuid PRIMARY KEY,code text,product_type text,status text,access_mode text,price_minor bigint,currency text,course_id uuid UNIQUE,is_visible boolean,revision int)`,
		`INSERT INTO paths VALUES ('00000000-0000-4000-8000-000000000010',NULL,'active',true,'{}')`,
		`INSERT INTO subjects VALUES ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000010',NULL,'active',true,'{}')`,
		`INSERT INTO courses(id,path_id,subject_id,title,description,instructor_name,duration_minutes,level,owner_type,workflow_status,reviewer_notes,is_visible,is_published,drip_content_enabled,certificate_enabled,presentation,revision) VALUES
			('00000000-0000-4000-8000-000000000c11','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020','Priced Course','Desc','Inst',60,'beginner','platform','approved','',true,true,false,false,'{"price":50,"currency":"SAR"}',1),
			('00000000-0000-4000-8000-000000000c12','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020','Free Course','Desc','Inst',30,'beginner','platform','approved','',true,true,false,false,'{"price":0}',1)`,
		`INSERT INTO course_modules VALUES ('00000000-0000-4000-8000-000000000d11','00000000-0000-4000-8000-000000000c11','M1','',1,'active'),('00000000-0000-4000-8000-000000000d12','00000000-0000-4000-8000-000000000c12','M2','',1,'active')`,
		`INSERT INTO lessons(id,path_id,subject_id,title,description,lesson_type,duration_seconds,is_locked,workflow_status,is_visible) VALUES ('00000000-0000-4000-8000-000000000e11','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020','L1','','video',60,false,'approved',true)`,
		`INSERT INTO course_lessons VALUES ('00000000-0000-4000-8000-000000000d11','00000000-0000-4000-8000-000000000e11',false,1),('00000000-0000-4000-8000-000000000d12','00000000-0000-4000-8000-000000000e11',true,1)`,
	} {
		if _, err := db.Exec(ctx, sql); err != nil {
			t.Fatalf("setup: %v", err)
		}
	}

	repo := New(db, operationspg.NewAuditWriter())
	pricedID := "00000000-0000-4000-8000-000000000c11"
	freeID := "00000000-0000-4000-8000-000000000c12"

	// Unconfigured course (even price=0) without a Commerce product is NOT ready
	if ready, err := repo.CourseReadyForApproval(ctx, freeID); err != nil || ready {
		t.Fatalf("expected unconfigured course without Commerce product ready=false, got ready=%v err=%v", ready, err)
	}
	// Explicit active visible free Commerce product makes free course ready
	if _, err := db.Exec(ctx, `INSERT INTO commerce_products VALUES ('00000000-0000-4000-8000-000000000f12','COURSE-C12','course','active','free',0,'SAR',$1::uuid,true,1)`, freeID); err != nil {
		t.Fatal(err)
	}
	if ready, err := repo.CourseReadyForApproval(ctx, freeID); err != nil || !ready {
		t.Fatalf("expected explicit free course with active offer ready=true, got ready=%v err=%v", ready, err)
	}
	// Legacy presentation price cannot override an explicitly configured free offer.
	if _, err := db.Exec(ctx, `UPDATE courses SET presentation='{"price":50}'::jsonb WHERE id=$1::uuid`, freeID); err != nil {
		t.Fatal(err)
	}
	if ready, err := repo.CourseReadyForApproval(ctx, freeID); err != nil || !ready {
		t.Fatalf("expected explicit free offer to remain authoritative, got ready=%v err=%v", ready, err)
	}

	// Priced course without Commerce product is NOT ready
	if ready, err := repo.CourseReadyForApproval(ctx, pricedID); err != nil || ready {
		t.Fatalf("expected priced course without offer ready=false, got ready=%v err=%v", ready, err)
	}

	// Inactive or hidden offer still NOT ready
	if _, err := db.Exec(ctx, `INSERT INTO commerce_products VALUES ('00000000-0000-4000-8000-000000000f11','COURSE-C11','course','inactive','paid',5000,'SAR',$1::uuid,true,1)`, pricedID); err != nil {
		t.Fatal(err)
	}
	if ready, err := repo.CourseReadyForApproval(ctx, pricedID); err != nil || ready {
		t.Fatalf("expected priced course with inactive offer ready=false, got ready=%v err=%v", ready, err)
	}

	// Active visible paid offer makes course ready AND projects onto GetCourse, ListCourses, GetLearnerCourse
	if _, err := db.Exec(ctx, `UPDATE commerce_products SET status='active' WHERE course_id=$1::uuid`, pricedID); err != nil {
		t.Fatal(err)
	}
	if ready, err := repo.CourseReadyForApproval(ctx, pricedID); err != nil || !ready {
		t.Fatalf("expected priced course with active visible paid offer ready=true, got ready=%v err=%v", ready, err)
	}

	// An offer withdrawn after the readiness read must block the write.
	if _, err := db.Exec(ctx, `UPDATE commerce_products SET is_visible=false WHERE course_id=$1::uuid`, pricedID); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.SetCourseWorkflow(ctx, "00000000-0000-4000-8000-000000000f11", pricedID, 1, content.WorkflowApproved, ""); !errors.Is(err, contentapp.ErrWorkflow) {
		t.Fatalf("approval after offer withdrawal: got %v, want ErrWorkflow", err)
	}
	if _, err := db.Exec(ctx, `UPDATE commerce_products SET is_visible=true WHERE course_id=$1::uuid`, pricedID); err != nil {
		t.Fatal(err)
	}
	approved, err := repo.SetCourseWorkflow(ctx, "00000000-0000-4000-8000-000000000f11", pricedID, 1, content.WorkflowApproved, "")
	if err != nil || approved.Revision != 2 || approved.WorkflowStatus != content.WorkflowApproved {
		t.Fatalf("approval with qualifying offer did not persist: revision=%d status=%q err=%v", approved.Revision, approved.WorkflowStatus, err)
	}

	course, err := repo.GetCourse(ctx, pricedID)
	if err != nil || course.CommerceOffer == nil || course.CommerceOffer.PriceMinor != 5000 || course.CommerceOffer.Currency != "SAR" {
		t.Fatalf("expected projected CommerceOffer on GetCourse, got %+v err=%v", course.CommerceOffer, err)
	}
	page, err := repo.ListCourses(ctx, content.ListQuery{Page: 1, Limit: 10})
	if err != nil || len(page.Items) == 0 {
		t.Fatalf("ListCourses failed: %v", err)
	}
	lc, err := repo.GetLearnerCourse(ctx, pricedID)
	if err != nil || lc.CommerceOffer == nil || lc.CommerceOffer.PriceMinor != 5000 {
		t.Fatalf("expected projected CommerceOffer on GetLearnerCourse, got %+v err=%v", lc.CommerceOffer, err)
	}

	// Publication re-checks the same readiness as approval: an offer hidden
	// after approval must not reach the student surface.
	if _, err := db.Exec(ctx, `UPDATE courses SET is_published=false WHERE id=$1::uuid`, pricedID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE commerce_products SET is_visible=false WHERE course_id=$1::uuid`, pricedID); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.SetCoursePublication(ctx, "00000000-0000-4000-8000-000000000f11", pricedID, approved.Revision, true); !errors.Is(err, contentapp.ErrWorkflow) {
		t.Fatalf("publication with withdrawn offer: got %v, want ErrWorkflow", err)
	}
	if _, err := db.Exec(ctx, `UPDATE commerce_products SET is_visible=true WHERE course_id=$1::uuid`, pricedID); err != nil {
		t.Fatal(err)
	}
	published, err := repo.SetCoursePublication(ctx, "00000000-0000-4000-8000-000000000f11", pricedID, approved.Revision, true)
	if err != nil || !published.IsPublished || published.Revision != approved.Revision+1 {
		t.Fatalf("publication with restored offer: rev=%d published=%v err=%v", published.Revision, published.IsPublished, err)
	}
	if _, err := repo.SetCoursePublication(ctx, "00000000-0000-4000-8000-000000000f11", pricedID, published.Revision, false); err != nil {
		t.Fatalf("unpublish must remain allowed: %v", err)
	}
}
