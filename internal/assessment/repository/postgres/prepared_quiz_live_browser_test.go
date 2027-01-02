package postgres

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	aipg "github.com/nasef6464/almeaago/internal/ai/repository/postgres"
	aihttp "github.com/nasef6464/almeaago/internal/ai/transport/http"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessmentcatalog "github.com/nasef6464/almeaago/internal/assessment/catalog"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	commercepg "github.com/nasef6464/almeaago/internal/commerce/repository/postgres"
	commercehttp "github.com/nasef6464/almeaago/internal/commerce/transport/http"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	contenthttp "github.com/nasef6464/almeaago/internal/content/transport/http"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitypg "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	identityhttp "github.com/nasef6464/almeaago/internal/identity/transport/http"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	"github.com/nasef6464/almeaago/internal/learning/navigation"
	learningpg "github.com/nasef6464/almeaago/internal/learning/repository/postgres"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	orghttp "github.com/nasef6464/almeaago/internal/organizations/transport/http"
	"github.com/nasef6464/almeaago/internal/platform/security"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	questionpg "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
	reportingpg "github.com/nasef6464/almeaago/internal/reporting/repository/postgres"
	reportinghttp "github.com/nasef6464/almeaago/internal/reporting/transport/http"
	taxonomyapp "github.com/nasef6464/almeaago/internal/taxonomy/application"
	taxonomypg "github.com/nasef6464/almeaago/internal/taxonomy/repository/postgres"
	taxonomyhttp "github.com/nasef6464/almeaago/internal/taxonomy/transport/http"
)

// Keep the real learner API and permissions while replacing the external video store.
type learnerChoiceGridMedia struct{}

func (learnerChoiceGridMedia) PresignGet(_ context.Context, assetID string, _ time.Duration) (string, error) {
	if assetID != "00000000-0000-0000-0000-000000000094" {
		return "", fmt.Errorf("unexpected learner choice media asset %s", assetID)
	}
	return "/review-fixture.webm", nil
}

// Synthetic local media fixture: real content reader must resolve the exact upload
// association; only its known private object gets a browser-intercepted test URL.
type preparedBrowserMediaPresigner struct{}

func (preparedBrowserMediaPresigner) PresignGet(_ context.Context, assetID string, _ time.Duration) (string, error) {
	if assetID != "00000000-0000-4000-8000-000000000203" {
		return "", errors.New("unexpected synthetic video asset")
	}
	return "/review-fixture.webm", nil
}

type bulkArchivePersistence struct {
	archived       int
	revisions      int
	options        int
	currentSkills  int
	history        int
	historySkills  int
	linkedArchived int
	pinned         int
}

// bulkArchiveSuccessMarkers is the only source of both archive success
// markers. Every persistence assertion must pass before either marker exists;
// a query error or any failed count returns no marker at all.
func bulkArchiveSuccessMarkers(counts bulkArchivePersistence, queryErr error) ([]string, error) {
	if queryErr != nil || counts.archived != 1 || counts.revisions != 2 || counts.options != 8 ||
		counts.currentSkills != 1 || counts.history != 1 || counts.historySkills != 1 ||
		counts.linkedArchived != 1 || counts.pinned < 1 {
		return nil, fmt.Errorf("bulk archive persistence: %d/%d/%d/%d/%d/%d/%d/%d %v",
			counts.archived, counts.revisions, counts.options, counts.currentSkills,
			counts.history, counts.historySkills, counts.linkedArchived, counts.pinned, queryErr)
	}
	return []string{
		"ACTUAL_BULK_ARCHIVE_POSTGRES: independent two-version question archived with versions/options/current and historical taxonomy preserved; assessment-pinned question archived with references preserved",
		// Compatibility alias for the database workflow definition still on
		// main, which greps the pre-archive marker name. The verified
		// operation is archive-only; no rows are deleted. Remove this alias
		// once the updated database.yml lands with the archive marker.
		"ACTUAL_BULK_DELETE_POSTGRES: legacy CI marker alias for the archive-only verification above; no rows deleted",
	}, nil
}

func TestBulkArchiveSuccessMarkersRequireEveryPersistenceAssertion(t *testing.T) {
	valid := bulkArchivePersistence{
		archived: 1, revisions: 2, options: 8, currentSkills: 1,
		history: 1, historySkills: 1, linkedArchived: 1, pinned: 1,
	}
	markers, err := bulkArchiveSuccessMarkers(valid, nil)
	if err != nil || len(markers) != 2 {
		t.Fatalf("valid persistence must produce both markers: markers=%v err=%v", markers, err)
	}
	for _, marker := range markers {
		if !strings.Contains(marker, "_POSTGRES:") {
			t.Fatalf("unexpected success marker %q", marker)
		}
	}

	failures := map[string]func(*bulkArchivePersistence){
		"question not archived":        func(c *bulkArchivePersistence) { c.archived = 0 },
		"version missing":              func(c *bulkArchivePersistence) { c.revisions = 1 },
		"option missing":               func(c *bulkArchivePersistence) { c.options = 7 },
		"current skill link missing":   func(c *bulkArchivePersistence) { c.currentSkills = 0 },
		"version taxonomy missing":     func(c *bulkArchivePersistence) { c.history = 0 },
		"historical skill missing":     func(c *bulkArchivePersistence) { c.historySkills = 0 },
		"pinned question not archived": func(c *bulkArchivePersistence) { c.linkedArchived = 0 },
		"assessment reference missing": func(c *bulkArchivePersistence) { c.pinned = 0 },
	}
	for name, mutate := range failures {
		t.Run(name, func(t *testing.T) {
			counts := valid
			mutate(&counts)
			markers, err := bulkArchiveSuccessMarkers(counts, nil)
			if err == nil || len(markers) != 0 {
				t.Fatalf("failed assertion produced success markers: markers=%v err=%v", markers, err)
			}
		})
	}
	t.Run("query error", func(t *testing.T) {
		markers, err := bulkArchiveSuccessMarkers(valid, errors.New("query failed"))
		if err == nil || len(markers) != 0 {
			t.Fatalf("query error produced success markers: markers=%v err=%v", markers, err)
		}
	})
}

func TestPreparedQuizLiveBrowser(t *testing.T) {
	if os.Getenv("PREPARED_QUIZ_LIVE_BROWSER") != "1" {
		t.Skip("opt-in browser and disposable local database required")
	}
	// The existing Database CI entry point also runs the placement and grading
	// regression, which uses the real database without a browser.
	if !t.Run("published question revisions and placement snapshots", testPublishedPreparedAssessmentQuestionSnapshot) {
		return
	}
	if !t.Run("single-shot HTTP snapshot completion", testSingleShotQuestionSnapshotHTTP) {
		return
	}
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("disposable local PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Minute)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := fmt.Sprintf("prepared_browser_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 45*time.Second)
		defer cleanupCancel()
		if _, cleanupErr := admin.Exec(cleanupCtx, "DROP SCHEMA "+quoted+" CASCADE"); cleanupErr != nil {
			t.Logf("isolated schema cleanup failed: %v", cleanupErr)
		}
	}()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	cfg.MaxConns = 6
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer closePreparedBrowserResource(db.Close)
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(files)
	for _, file := range files {
		sql, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(sql)); e != nil {
			t.Fatalf("migration %s: %v", filepath.Base(file), e)
		}
	}
	identityRepo := identitypg.New(db)
	password := rand.Text() + "Aa9!"
	hash, err := security.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	var adminUser identity.User
	for _, u := range []struct {
		name, email string
		role        identity.Role
	}{
		{"مسؤول الاختبار", "prepared-admin@example.invalid", identity.RoleAdmin},
		{"طالب الاختبار", "prepared-owner@example.invalid", identity.RoleStudent},
		{"طالب آخر", "prepared-other@example.invalid", identity.RoleStudent},
	} {
		created, createErr := identityRepo.CreateUser(ctx, u.name, u.email, hash, u.role)
		if createErr != nil {
			t.Fatal(createErr)
		}
		if u.role == identity.RoleAdmin {
			adminUser = created
		}
	}
	_, err = db.Exec(ctx, `
INSERT INTO paths(id,code,name) VALUES ('00000000-0000-4000-8000-000000000003','LIVE-P','مسار تجريبي');
INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','LIVE-S','مادة تجريبية');
INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES ('00000000-0000-0000-0000-000000000005','LIVE-Q','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,video_url) VALUES ('00000000-0000-0000-0000-000000000005',1,'mcq','سؤال تجريبي',0,'/review-fixture.webm');
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000005',1,0,'نعم'),('00000000-0000-0000-0000-000000000005',1,1,'لا');`)
	if err != nil {
		t.Fatal(err)
	}
	if os.Getenv("PREPARED_FULL_MOCK_PROFILE") == "1" {
		_, err = db.Exec(ctx, `
UPDATE paths SET code='LIVE-QUDRAT',name='مسار قدرات تجريبي' WHERE id='00000000-0000-4000-8000-000000000003';
INSERT INTO questions(question_code,path_id,subject_id,workflow_status)
SELECT 'LIVE-PROFILE-'||n,'00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','approved' FROM generate_series(1,119) n;
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
SELECT id,1,'mcq','سؤال محاكاة اصطناعي '||question_code,0 FROM questions WHERE question_code LIKE 'LIVE-PROFILE-%';
INSERT INTO question_options(question_id,version,option_index,option_text)
SELECT id,1,n,'خيار تجريبي '||n FROM questions CROSS JOIN generate_series(0,3) n WHERE question_code LIKE 'LIVE-PROFILE-%';`)
		if err != nil {
			t.Fatal(err)
		}
	}
	if os.Getenv("PREPARED_STAFF_AUTHORING") == "1" {
		trainer, createErr := identityRepo.CreateUser(ctx, "مدرب تجريبي", "prepared-trainer@example.invalid", hash, identity.RoleTeacher)
		if createErr != nil {
			t.Fatal(createErr)
		}
		if _, err = db.Exec(ctx, `INSERT INTO content_trainer_path_scopes(user_id,path_id) VALUES($1::uuid,'00000000-0000-4000-8000-000000000003')`, trainer.ID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO content_trainer_permissions(user_id,permissions) VALUES($1::uuid,'{"manageAssessments":true}'::jsonb)`, trainer.ID); err != nil {
			t.Fatal(err)
		}
	}
	if os.Getenv("PREPARED_STAFF_CONTINUOUS") == "1" {
		reviewer, createErr := identityRepo.CreateUser(ctx, "مراجع تجريبي", "prepared-reviewer@example.invalid", hash, identity.RoleTeacher)
		if createErr != nil {
			t.Fatal(createErr)
		}
		_, err = db.Exec(ctx, `INSERT INTO content_trainer_path_scopes(user_id,path_id) VALUES($1::uuid,'00000000-0000-4000-8000-000000000003')`, reviewer.ID)
		if err != nil {
			t.Fatal(err)
		}
		_, err = db.Exec(ctx, `INSERT INTO content_trainer_permissions(user_id,permissions) VALUES($1::uuid,'{"manageQuestions":true,"canPublish":true,"canDelete":false}'::jsonb)`, reviewer.ID)
		if err != nil {
			t.Fatal(err)
		}
		_, err = db.Exec(ctx, `WITH new_questions AS (
 INSERT INTO questions(question_code,path_id,subject_id,workflow_status,assigned_reviewer_id,assigned_teacher_id,updated_at)
 SELECT 'LIVE-TRAINER-REVIEW-'||n,'00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','pending_review',$1::uuid, CASE WHEN n=1 THEN $1::uuid ELSE NULL END, now()-n*interval '1 second' FROM generate_series(1,52) n RETURNING id,question_code
), new_versions AS (
 INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
 SELECT id,1,'mcq','نص المراجعة الكامل '||question_code,0 FROM new_questions RETURNING question_id
)
INSERT INTO question_options(question_id,version,option_index,option_text)
SELECT question_id,1,n,'اختيار المراجعة '||n FROM new_versions CROSS JOIN generate_series(0,3) n`, reviewer.ID)
		if err != nil {
			t.Fatal(err)
		}
		_, err = db.Exec(ctx, `INSERT INTO questions(question_code,path_id,subject_id,workflow_status) VALUES
('LIVE-STAFF-BULK-PENDING','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','pending_review'),
('LIVE-STAFF-BULK-ARCHIVED','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','archived');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
SELECT id,1,'mcq','نص المراجعة الكامل '||question_code,0 FROM questions WHERE question_code LIKE 'LIVE-STAFF-BULK-%';
INSERT INTO question_options(question_id,version,option_index,option_text)
SELECT id,1,n,'اختيار المراجعة '||n FROM questions CROSS JOIN generate_series(0,3) n WHERE question_code LIKE 'LIVE-STAFF-BULK-%';`)
		if err != nil {
			t.Fatal(err)
		}
		_, err = db.Exec(ctx, `INSERT INTO questions(question_code,path_id,subject_id,workflow_status,assigned_reviewer_id)
SELECT 'LIVE-NO-REVIEW-GRANT','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','pending_review',id FROM users WHERE email='prepared-trainer@example.invalid';
INSERT INTO questions(question_code,path_id,subject_id,workflow_status,owner_type,owner_id,assigned_teacher_id)
SELECT 'LIVE-OWN-TRAINER-REVIEW','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','pending_review','teacher',id,id FROM users WHERE email='prepared-trainer@example.invalid';
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
SELECT id,1,'mcq','نص المراجعة الكامل '||question_code,0 FROM questions WHERE question_code IN ('LIVE-NO-REVIEW-GRANT','LIVE-OWN-TRAINER-REVIEW');
INSERT INTO question_options(question_id,version,option_index,option_text)
SELECT id,1,n,'اختيار المراجعة '||n FROM questions CROSS JOIN generate_series(0,3) n WHERE question_code IN ('LIVE-NO-REVIEW-GRANT','LIVE-OWN-TRAINER-REVIEW');`)
		if err != nil {
			t.Fatal(err)
		}

	}
	if os.Getenv("PREPARED_TRAINER_SCOPE_CHOICES") == "1" {
		scoped, createErr := identityRepo.CreateUser(ctx, "مدرب مادة تجريبي", "prepared-subject-trainer@example.invalid", hash, identity.RoleTeacher)
		if createErr != nil {
			t.Fatal(createErr)
		}
		_, err = db.Exec(ctx, `
INSERT INTO paths(id,code,name,sort_order) VALUES('00000000-0000-4000-8000-000000000301','LIVE-SCOPE-P','مسار الإسناد الثاني',50);
INSERT INTO subjects(id,path_id,code,name) VALUES('00000000-0000-4000-8000-000000000302','00000000-0000-4000-8000-000000000301','LIVE-SCOPE-S','مادة الإسناد فقط'),('00000000-0000-4000-8000-000000000303','00000000-0000-4000-8000-000000000301','LIVE-SCOPE-FORBIDDEN','مادة غير مسندة');
INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES('00000000-0000-4000-8000-000000000304','LIVE-SCOPE-Q','00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000302','approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES('00000000-0000-4000-8000-000000000304',1,'mcq','سؤال الإسناد التجريبي',0);
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES('00000000-0000-4000-8000-000000000304',1,0,'نعم'),('00000000-0000-4000-8000-000000000304',1,1,'لا');`)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO content_trainer_subject_scopes(user_id,subject_id) VALUES($1::uuid,'00000000-0000-4000-8000-000000000302')`, scoped.ID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO content_trainer_permissions(user_id,permissions) VALUES($1::uuid,'{"manageAssessments":true}'::jsonb)`, scoped.ID); err != nil {
			t.Fatal(err)
		}
	}
	if os.Getenv("PREPARED_SCHOOL_AUTHORING") == "1" {
		teacher, createErr := identityRepo.CreateUser(ctx, "معلم تجريبي", "prepared-school-teacher@example.invalid", hash, identity.RoleTeacher)
		if createErr != nil {
			t.Fatal(createErr)
		}
		_, err = db.Exec(ctx, `
INSERT INTO schools(id,code,name) VALUES ('00000000-0000-4000-8000-000000000091','LIVE-AUTHOR-SCHOOL','مدرسة التأليف التجريبية');
INSERT INTO classes(id,school_id,code,name) VALUES ('00000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000091','LIVE-AUTHOR-CLASS','فصل الإسناد التجريبي');
INSERT INTO school_contracts(school_id,status) VALUES ('00000000-0000-4000-8000-000000000091','active');
INSERT INTO school_contract_modules(contract_id,module_code,enabled) SELECT id,module_code,true FROM school_contracts CROSS JOIN (VALUES ('SCHOOL_ASSESSMENTS'),('QUESTION_BANK')) AS modules(module_code) WHERE school_id='00000000-0000-4000-8000-000000000091';
INSERT INTO school_memberships(school_id,user_id,role,status) SELECT '00000000-0000-4000-8000-000000000091',id,'student','active' FROM users WHERE email='prepared-owner@example.invalid';
INSERT INTO class_memberships(class_id,user_id,status) SELECT '00000000-0000-4000-8000-000000000092',id,'active' FROM users WHERE email='prepared-owner@example.invalid';`)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES('00000000-0000-4000-8000-000000000091',$1::uuid,'teacher','active')`, teacher.ID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id) VALUES('00000000-0000-4000-8000-000000000091',$1::uuid,'00000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000004')`, teacher.ID); err != nil {
			t.Fatal(err)
		}
	}
	_, err = db.Exec(ctx, `
INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-0000-0000-000000000020','00000000-0000-4000-8000-000000000004','LIVE-MAIN','المهارة الرئيسية','main');
INSERT INTO skills(id,subject_id,parent_skill_id,code,name,kind) VALUES ('00000000-0000-0000-0000-000000000021','00000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000020','LIVE-SUB','مهارة فرعية تجريبية','sub');
INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-0000-0000-000000000097','00000000-0000-4000-8000-000000000004','LIVE-RETAG','مهارة التصنيف الجديد','main');
INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000021','sub');
INSERT INTO foundation_topics(id,subject_id,path_id,code,title) VALUES ('00000000-0000-0000-0000-000000000023','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','LIVE-PARENT','موضوع رئيسي تجريبي');
INSERT INTO foundation_topics(id,subject_id,path_id,parent_topic_id,code,title) VALUES ('00000000-0000-0000-0000-000000000022','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000023','LIVE-TOPIC','موضوع تأسيس تجريبي');
INSERT INTO topic_skill_links(topic_id,skill_id,relation_type) VALUES ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000021','primary');
INSERT INTO lessons(id,path_id,subject_id,title,lesson_type,video_url,video_source,workflow_status) VALUES
 ('00000000-0000-0000-0000-000000000024','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','مقطع شرح تجريبي أول','video','/review-fixture.webm','upload','approved'),
 ('00000000-0000-0000-0000-000000000025','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','مقطع شرح تجريبي ثان','video','https://www.youtube.com/watch?v=dQw4w9WgXcQ','youtube','approved');
INSERT INTO library_items(id,path_id,subject_id,title,item_type,external_url,workflow_status,is_visible) VALUES
 ('00000000-0000-0000-0000-000000000081','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','ملف دعم المهارة التجريبي','pdf','https://example.invalid/foundation.pdf','approved',true);
INSERT INTO topic_library_items(topic_id,library_item_id,sort_order) VALUES ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000081',1);
INSERT INTO topic_lessons(topic_id,lesson_id,sort_order) VALUES ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000024',1),('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000025',2);`)
	if err != nil {
		t.Fatal(err)
	}
	if os.Getenv("PREPARED_STAFF_CONTINUOUS") == "1" {
		_, err = db.Exec(ctx, `-- Test review permissions and workflow independently of taxonomy rejection.
INSERT INTO question_skill_links(question_id,skill_id,relation_type)
SELECT q.id,s.id,s.kind FROM questions q JOIN skills s ON s.subject_id=q.subject_id
WHERE s.code IN ('LIVE-MAIN','LIVE-SUB')
  AND (q.question_code LIKE 'LIVE-TRAINER-REVIEW-%' OR q.question_code LIKE 'LIVE-STAFF-BULK-%'
       OR q.question_code IN ('LIVE-NO-REVIEW-GRANT','LIVE-OWN-TRAINER-REVIEW'));
INSERT INTO questions(id,question_code,path_id,subject_id,current_version,published_version,workflow_status)
VALUES ('00000000-0000-4000-8000-000000005001','LIVE-Q-DISPOSABLE','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',2,2,'approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES
('00000000-0000-4000-8000-000000005001',1,'mcq','نص قديم تجريبي',0),('00000000-0000-4000-8000-000000005001',2,'mcq','سؤال مستقل قابل للحذف',0);
INSERT INTO question_options(question_id,version,option_index,option_text)
SELECT '00000000-0000-4000-8000-000000005001',v,n,'اختيار '||n FROM generate_series(1,2) v CROSS JOIN generate_series(0,3) n;
INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES
('00000000-0000-4000-8000-000000005001','00000000-0000-0000-0000-000000000020','main');
INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES
('00000000-0000-4000-8000-000000005001',1,'00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004');
INSERT INTO question_version_taxonomy_skills(question_id,question_version,skill_id,relation_type) VALUES
('00000000-0000-4000-8000-000000005001',1,'00000000-0000-0000-0000-000000000020','main');`)
		if err != nil {
			t.Fatal(err)
		}
	}
	if os.Getenv("PREPARED_EMPTY_MAPPED_TOPIC") == "1" {
		// A mapped topic with no approved learning resource must never become a result CTA.
		if _, err = db.Exec(ctx, `INSERT INTO foundation_topics(id,subject_id,path_id,code,title,sort_order) VALUES ('00000000-0000-0000-0000-000000000019','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','LIVE-EMPTY-TOPIC','موضوع بلا موارد',0);
INSERT INTO topic_skill_links(topic_id,skill_id,relation_type) VALUES ('00000000-0000-0000-0000-000000000019','00000000-0000-0000-0000-000000000021','primary')`); err != nil {
			t.Fatal(err)
		}
	}
	if os.Getenv("PREPARED_COURSE_PROGRESS") == "1" {
		_, err = db.Exec(ctx, `
INSERT INTO courses(id,path_id,subject_id,title,workflow_status,is_published,is_visible,owner_type) VALUES ('00000000-0000-0000-0000-000000000031','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','دورة تقدم تجريبية','approved',true,true,'platform');
INSERT INTO course_modules(id,course_id,title) VALUES ('00000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-000000000031','قسم تجريبي');
INSERT INTO lessons(id,path_id,subject_id,title,lesson_type,content_text,workflow_status,is_visible,is_locked) VALUES
 ('00000000-0000-0000-0000-000000000033','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','الدرس التجريبي الأول','text','محتوى الدرس الأول','approved',true,false),
 ('00000000-0000-0000-0000-000000000034','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','الدرس التجريبي الثاني','text','محتوى الدرس الثاني','approved',true,false);
INSERT INTO course_lessons(module_id,lesson_id,sort_order,is_preview) VALUES
 ('00000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-000000000033',1,true),
 ('00000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-000000000034',2,true);`)
		if err != nil {
			t.Fatalf("course progress fixture: %v", err)
		}
	}
	if os.Getenv("PREPARED_LEARNER_CHOICE_GRID") == "1" {
		_, err = db.Exec(ctx, `
UPDATE question_versions SET text_content='أي قيمة تمثل سرعة الجسم؟',source_meta='{"learnerPresentation":{"optionLabelStyle":"latin"}}'::jsonb WHERE question_id='00000000-0000-0000-0000-000000000005' AND version=1;
UPDATE question_options SET option_text=CASE option_index WHEN 0 THEN '٥ م/ث' ELSE '١٠ م/ث' END WHERE question_id='00000000-0000-0000-0000-000000000005' AND version=1;
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000005',1,2,'١٥ م/ث'),('00000000-0000-0000-0000-000000000005',1,3,'٢٠ م/ث');
INSERT INTO review_cards(student_id,question_id,question_version,path_id,subject_id,primary_skill_id,review_type,saved_for_review,saved_at,has_mistake,next_review_at)
SELECT id,'00000000-0000-0000-0000-000000000005',1,'00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000021','saved_review',true,now(),false,now()-interval '1 hour' FROM users WHERE email='prepared-owner@example.invalid';
INSERT INTO skill_progress(student_id,path_id,subject_id,skill_id,mastery,status,attempts,evidence_count)
SELECT id,'00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000021',40,'weak',1,1 FROM users WHERE email='prepared-owner@example.invalid';
INSERT INTO assets(id,object_key,mime_type,size_bytes) VALUES ('00000000-0000-0000-0000-000000000094','courses/videos/learner-choice.webm','video/webm',1024);
INSERT INTO courses(id,path_id,subject_id,title,workflow_status,is_published,is_visible,owner_type) VALUES ('00000000-0000-0000-0000-000000000091','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','دورة تدريب الاختيارات','approved',true,true,'platform');
INSERT INTO course_modules(id,course_id,title) VALUES ('00000000-0000-0000-0000-000000000092','00000000-0000-0000-0000-000000000091','قسم الاختيارات');
INSERT INTO lessons(id,path_id,subject_id,title,lesson_type,video_url,video_source,content_text,workflow_status,is_visible,is_locked) VALUES
 ('00000000-0000-0000-0000-000000000093','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','درس سرعة الجسم','video','','upload','{"interactiveQuestions":[{"id":"speed-choice-grid","timestamp":0,"mustPass":true,"actionOnFail":"continue","inlineQuestion":{"text":"أي قيمة تمثل سرعة الجسم في المثال؟","options":["٥ م/ث","١٠ م/ث","١٥ م/ث","٢٠ م/ث"],"correctOptionIndex":0,"learnerPresentation":{"optionLabelStyle":"latin"}}}]}','approved',true,false);
INSERT INTO course_lessons(module_id,lesson_id,sort_order,is_preview) VALUES ('00000000-0000-0000-0000-000000000092','00000000-0000-0000-0000-000000000093',1,true);
INSERT INTO lesson_assets(lesson_id,asset_id,purpose,sort_order) VALUES ('00000000-0000-0000-0000-000000000093','00000000-0000-0000-0000-000000000094','video',0);`)
		if err != nil {
			t.Fatalf("learner choice grid fixture: %v", err)
		}
	}

	if os.Getenv("PREPARED_QUESTION_NOTES") == "1" {
		_, err = db.Exec(ctx, `
INSERT INTO assets(id,object_key,public_url,mime_type,size_bytes) VALUES ('00000000-0000-0000-0000-000000000078','test/motion.svg','data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22160%22 viewBox=%220 0 400 160%22%3E%3Crect width=%22400%22 height=%22160%22 rx=%2212%22 fill=%22%23fff%22/%3E%3Cpath d=%22M44 20V125H370M44 120L350 32%22 fill=%22none%22 stroke=%22%23295da7%22 stroke-width=%223%22/%3E%3Ctext x=%22147%22 y=%22149%22 fill=%22%232d3748%22%3ETime (s)%3C/text%3E%3C/svg%3E','image/svg+xml',300);
UPDATE question_versions SET text_content='LIVE-Q · ما سرعة الجسم في الشكل المجاور؟',image_asset_id='00000000-0000-0000-0000-000000000078',image_alt='رسم الحركة التجريبي',source_meta='{"learnerPresentation":{"questionNumber":"742","showQuestionNumber":true}}'::jsonb WHERE question_id='00000000-0000-0000-0000-000000000005' AND version=1;
UPDATE question_options SET option_text=CASE option_index WHEN 0 THEN '٥ م/ث' ELSE '١٠ م/ث' END WHERE question_id='00000000-0000-0000-0000-000000000005' AND version=1;
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000005',1,2,'١٥ م/ث'),('00000000-0000-0000-0000-000000000005',1,3,'٢٠ م/ث');`)
		if err != nil {
			t.Fatalf("question notes fixture: %v", err)
		}
	}
	if os.Getenv("PREPARED_IMAGE_QUIZ") == "1" {
		_, err = db.Exec(ctx, `
INSERT INTO assets(id,object_key,public_url,mime_type,size_bytes) VALUES ('00000000-0000-0000-0000-000000000027','test/question.svg','data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect width="80" height="80" fill="white"/%3E%3C/svg%3E','image/svg+xml',80);
UPDATE question_versions SET image_asset_id='00000000-0000-0000-0000-000000000027',image_alt='صورة السؤال الكاملة',options_embedded_in_image=true,text_content='نص خاص بسياق الذكاء',source_meta='{"passage":"قطعة خاصة بسياق الذكاء","learnerPresentation":{"optionLabelStyle":"latin","showOptionText":true,"showOptionLabels":false}}'::jsonb WHERE question_id='00000000-0000-0000-0000-000000000005' AND version=1;
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000005',1,2,'إجابة ثالثة'),('00000000-0000-0000-0000-000000000005',1,3,'إجابة رابعة');`)
		if err != nil {
			t.Fatalf("image question fixture: %v", err)
		}
		if os.Getenv("PREPARED_IMAGE_ARABIC") == "1" {
			_, err = db.Exec(ctx, `UPDATE question_versions SET source_meta=jsonb_set(source_meta,'{learnerPresentation,optionLabelStyle}', '"arabic"'::jsonb) WHERE question_id='00000000-0000-0000-0000-000000000005' AND version=1`)
			if err != nil {
				t.Fatal(err)
			}
		}
	}
	questions := []assessment.QuestionPlacement{{QuestionID: "00000000-0000-0000-0000-000000000005", QuestionVersion: 1, Points: 1}}
	if os.Getenv("PREPARED_SKILL_FOLLOWUP") == "1" {
		_, err = db.Exec(ctx, `
UPDATE lessons SET video_url='' WHERE id='00000000-0000-0000-0000-000000000024';
INSERT INTO assets(id,object_key,mime_type,size_bytes,status) VALUES('00000000-0000-4000-8000-000000000203','courses/videos/synthetic-skill.webm','video/webm',100,'active');
INSERT INTO lesson_assets(lesson_id,asset_id,purpose) VALUES('00000000-0000-0000-0000-000000000024','00000000-0000-4000-8000-000000000203','video');

INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES
('00000000-0000-4000-8000-000000000201','LIVE-SKILL-A','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','approved'),
('00000000-0000-4000-8000-000000000202','LIVE-SKILL-B','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES
('00000000-0000-4000-8000-000000000201',1,'mcq','سؤال مهاري تجريبي ثان',0),('00000000-0000-4000-8000-000000000202',1,'mcq','سؤال مهاري تجريبي ثالث',0);
INSERT INTO question_options(question_id,version,option_index,option_text) SELECT q.id,1,n.idx,n.txt FROM questions q CROSS JOIN (VALUES(0,'نعم'),(1,'لا')) n(idx,txt) WHERE q.question_code IN ('LIVE-SKILL-A','LIVE-SKILL-B');
INSERT INTO question_skill_links(question_id,skill_id,relation_type) SELECT id,'00000000-0000-0000-0000-000000000021','sub' FROM questions WHERE question_code IN ('LIVE-SKILL-A','LIVE-SKILL-B');`)
		if err != nil {
			t.Fatal(err)
		}
		questions = append(questions, assessment.QuestionPlacement{QuestionID: "00000000-0000-4000-8000-000000000201", QuestionVersion: 1, SortOrder: 1, Points: 1}, assessment.QuestionPlacement{QuestionID: "00000000-0000-4000-8000-000000000202", QuestionVersion: 1, SortOrder: 2, Points: 1})
	}
	if os.Getenv("PREPARED_RESULT_ACTION_AUDIT") == "1" {
		_, err = db.Exec(ctx, `
INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000004','AUDIT-OTHER','مهارة غير مطلوبة','main'),('00000000-0000-4000-8000-000000000206','00000000-0000-4000-8000-000000000004','AUDIT-EMPTY','مهارة بلا أسئلة','main');
INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES ('00000000-0000-4000-8000-000000000205','AUDIT-OTHER-Q','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ('00000000-0000-4000-8000-000000000205',1,'mcq','سؤال من مهارة أخرى',0);
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-4000-8000-000000000205',1,0,'نعم'),('00000000-0000-4000-8000-000000000205',1,1,'لا');
INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES ('00000000-0000-4000-8000-000000000205','00000000-0000-4000-8000-000000000204','main');`)
		if err != nil {
			t.Fatal(err)
		}
	}

	auth := identityapp.NewService(identityRepo)
	adminService := identityapp.NewAdminService(identityRepo, reportingpg.NewAdminUserDirectory(db))
	repo := New(db, operationspg.NewAuditWriter())
	defs := assessmentapp.NewService(repo)
	reviewPolicy := os.Getenv("PREPARED_RESULT_REVIEW_POLICY")
	created, err := defs.Create(ctx, adminUser, assessment.Write{
		Code: "LIVE-PREPARED", OwnerType: assessment.OwnerPlatform, IsVisible: true,
		Version:   assessment.Version{Title: "اختبار تجريبي جاهز", PathID: "00000000-0000-4000-8000-000000000003", SubjectID: "00000000-0000-4000-8000-000000000004", Kind: assessment.KindNormal, NormalMode: assessment.ModeExam, OptionLayout: "auto", ShowResultsReport: reviewPolicy != "hidden", ShowAnswers: true, ShowExplanations: true, AllowQuestionReview: reviewPolicy != "no-review", MaxAttempts: 10, PassingScore: 60, Presentation: []byte(`{}`)},
		Questions: questions,
	})
	if err != nil {
		t.Fatalf("create assessment: %v", err)
	}
	for _, status := range []assessment.WorkflowStatus{assessment.WorkflowPendingReview, assessment.WorkflowApproved} {
		created, err = defs.SetWorkflow(ctx, adminUser, created.ID, created.Revision, status, "")
		if err != nil {
			t.Fatalf("workflow %s: %v", status, err)
		}
	}
	created, err = defs.SetPublication(ctx, adminUser, created.ID, created.Revision, true)
	if err != nil {
		t.Fatalf("publish assessment: %v", err)
	}
	if os.Getenv("PREPARED_RESULT_ACTION_AUDIT") == "1" {
		if _, err = db.Exec(ctx, `UPDATE assessment_versions SET max_attempts=2 WHERE assessment_id=$1::uuid AND version=1`, created.ID); err != nil {
			t.Fatal(err)
		}
	}

	if os.Getenv("PREPARED_SCHOOL_ASSIGNMENT") == "1" {
		_, err = db.Exec(ctx, `
INSERT INTO schools(id,code,name) VALUES ('00000000-0000-4000-8000-000000000090','LIVE-SCHOOL','مدرسة تجريبية');
INSERT INTO school_memberships(school_id,user_id,role,status)
 SELECT '00000000-0000-4000-8000-000000000090',id,'student','active' FROM users WHERE email='prepared-owner@example.invalid'`)
		if err != nil {
			t.Fatalf("create school membership fixture: %v", err)
		}
		_, err = db.Exec(ctx, `INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,created_by,targets_entire_school)
 VALUES ('00000000-0000-4000-8000-000000000091',$1::uuid,1,'00000000-0000-4000-8000-000000000090',$2::uuid,true)`, created.ID, adminUser.ID)
		if err != nil {
			t.Fatalf("create school assignment fixture: %v", err)
		}
	}
	if os.Getenv("PREPARED_COURSE_PROGRESS") == "1" {
		const courseID = "00000000-0000-0000-0000-000000000031"
		access := assessment.PlacementAccessFree
		if os.Getenv("PREPARED_COURSE_PURCHASE") == "1" {
			access = assessment.PlacementAccessPackage
		}
		_, err = repo.CreatePlacement(ctx, adminUser.ID, created.ID, assessment.PlacementWrite{CourseGuard: &assessment.CoursePlacementGuard{CourseID: courseID, AssessmentID: created.ID, CourseRevision: 1, AssessmentRevision: created.Revision}, Slot: assessment.PlacementCourse, ExpectedPublishedVersion: 1, PathID: "00000000-0000-4000-8000-000000000003", SubjectID: "00000000-0000-4000-8000-000000000004", CourseID: courseID, LessonID: "00000000-0000-0000-0000-000000000033", AccessType: access, IsVisible: true})
		if err != nil {
			t.Fatalf("create browser lesson placement: %v", err)
		}
	}
	if os.Getenv("PREPARED_IMAGE_QUIZ") == "1" {
		if _, err = db.Exec(ctx, `UPDATE assessment_versions SET randomize_options=true WHERE assessment_id=$1::uuid AND version=1`, created.ID); err != nil {
			t.Fatal(err)
		}
	}
	practiceFeedback := assessment.PracticeFeedbackAfterSubmission
	if os.Getenv("PREPARED_FEEDBACK_TEST") == "1" {
		practiceFeedback = assessment.PracticeFeedbackAfterAnswer
		if _, err = db.Exec(ctx, `UPDATE question_versions SET explanation='شرح تجريبي مثبت للإجابة' WHERE question_id='00000000-0000-0000-0000-000000000005' AND version=1`); err != nil {
			t.Fatal(err)
		}
	}
	_, err = db.Exec(ctx, fmt.Sprintf(`
INSERT INTO assessments(id,assessment_code) VALUES ('00000000-0000-0000-0000-000000000026','LIVE-TOPIC-PRACTICE');
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at,max_attempts,practice_feedback_mode,show_answers,show_explanations,randomize_questions) VALUES ('00000000-0000-0000-0000-000000000026',1,'تدريب الموضوع التجريبي','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','normal','practice','published',now(),10,'%s',true,true,false);
UPDATE assessments SET workflow_status='approved',is_published=true,published_version=1 WHERE id='00000000-0000-0000-0000-000000000026';
INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES ('00000000-0000-0000-0000-000000000026',1,'00000000-0000-0000-0000-000000000005',1);
INSERT INTO assessment_learning_placements(assessment_id,assessment_version,slot,path_id,subject_id,topic_id,is_visible) VALUES('00000000-0000-0000-0000-000000000026',1,'foundation','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000022',true)`, string(practiceFeedback)))
	if err != nil {
		t.Fatalf("create topic training: %v", err)
	}
	if os.Getenv("PREPARED_FEEDBACK_TEST") == "1" {
		_, err = db.Exec(ctx, `
INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES ('00000000-0000-4000-8000-000000000099','LIVE-FEEDBACK-SECOND','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES ('00000000-0000-4000-8000-000000000099',1,'mcq','سؤال التدريب الثاني',0,'شرح السؤال الثاني فقط');
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-4000-8000-000000000099',1,0,'اختيار صحيح'),('00000000-0000-4000-8000-000000000099',1,1,'اختيار خاطئ');
INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order) VALUES('00000000-0000-0000-0000-000000000026',1,'00000000-0000-4000-8000-000000000099',1,2);`)
		if err != nil {
			t.Fatal(err)
		}
	}
	_, err = db.Exec(ctx, `
INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000007','00000000-0000-4000-8000-000000000003','LIVE-S2','المادة الثانية');
INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES ('00000000-0000-0000-0000-000000000008','LIVE-Q2','00000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000007','approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ('00000000-0000-0000-0000-000000000008',1,'mcq','سؤال القسم الثاني',0);
INSERT INTO skills(id,subject_id,parent_skill_id,code,name,kind) VALUES
 ('00000000-0000-0000-0000-000000000027','00000000-0000-0000-0000-000000000007',NULL,'LIVE-S2-MAIN','الهندسة','main'),
 ('00000000-0000-0000-0000-000000000028','00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000027','LIVE-S2-SUB','المساحة','sub');
INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES
 ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000027','main'),
 ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000028','sub');
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000008',1,0,'صحيح'),('00000000-0000-0000-0000-000000000008',1,1,'خطأ');`)
	if err != nil {
		t.Fatal(err)
	}
	strict := true
	mode := "qiyas_strict"
	if os.Getenv("PREPARED_MOCK_FLEXIBLE") == "1" {
		strict = false
		mode = "flexible"
	}
	target := 80.0
	var firstSectionLimit *int
	if os.Getenv("PREPARED_MOCK_TIMED") == "1" {
		seconds := 8
		firstSectionLimit = &seconds
	}
	mock, err := defs.Create(ctx, adminUser, assessment.Write{
		Code: "LIVE-MOCK", OwnerType: assessment.OwnerPlatform, IsVisible: true,
		Version:   assessment.Version{Title: "محاكي قسمين", PathID: "00000000-0000-4000-8000-000000000003", Kind: assessment.KindMock, OptionLayout: "auto", MockCategory: "qudrat", MockTargetScore: &target, MockPresentationMode: mode, MockStrictSectionLock: &strict, ShowResultsReport: true, ShowAnswers: true, ShowExplanations: true, AllowQuestionReview: true, MaxAttempts: 5, Presentation: []byte(`{}`)},
		Sections:  []assessment.Section{{ID: "00000000-0000-0000-0000-000000000010", Title: "القسم الأول", SubjectID: "00000000-0000-4000-8000-000000000004", SortOrder: 1, TimeLimitSeconds: firstSectionLimit, Domain: "quantitative", StrictLock: strict}, {ID: "00000000-0000-0000-0000-000000000011", Title: "القسم الثاني", SubjectID: "00000000-0000-0000-0000-000000000007", SortOrder: 2, Domain: "verbal", StrictLock: strict}},
		Questions: []assessment.QuestionPlacement{{QuestionID: "00000000-0000-0000-0000-000000000005", QuestionVersion: 1, SectionID: "00000000-0000-0000-0000-000000000010", SortOrder: 1, Points: 1}, {QuestionID: "00000000-0000-0000-0000-000000000008", QuestionVersion: 1, SectionID: "00000000-0000-0000-0000-000000000011", SortOrder: 2, Points: 1}},
	})
	if err != nil {
		t.Fatalf("create strict mock: %v", err)
	}
	for _, status := range []assessment.WorkflowStatus{assessment.WorkflowPendingReview, assessment.WorkflowApproved} {
		mock, err = defs.SetWorkflow(ctx, adminUser, mock.ID, mock.Revision, status, "")
		if err != nil {
			t.Fatalf("mock workflow %s: %v", status, err)
		}
	}
	mock, err = defs.SetPublication(ctx, adminUser, mock.ID, mock.Revision, true)
	if err != nil {
		t.Fatalf("publish mock: %v", err)
	}
	attempts := assessmentapp.NewAttemptServiceWithLearning(repo, learningapp.NewService(learningpg.New(db), nil))
	if reviewPolicy == "missing-card" {
		// Model a historical attempt completed before review-card projection.
		attempts = assessmentapp.NewAttemptService(repo)
	}
	sessions := assessmentapp.NewSessionService(repo, defs)
	var publicCode string
	if os.Getenv("PREPARED_IMAGE_QUIZ") == "1" {
		session, sessionErr := sessions.Create(ctx, adminUser, assessment.SessionWrite{AssessmentID: created.ID, Channel: assessment.SessionBarcode})
		if sessionErr != nil {
			t.Fatalf("create public session: %v", sessionErr)
		}
		session, sessionErr = sessions.Status(ctx, adminUser, session.ID, assessment.SessionActive)
		if sessionErr != nil {
			t.Fatalf("activate public session: %v", sessionErr)
		}
		publicCode = session.SessionCode
		// Identical simultaneous starts must reuse one public attempt, even if
		// both arrive before the first transaction has committed.
		blocker, lockErr := db.Begin(ctx)
		if lockErr != nil {
			t.Fatal(lockErr)
		}
		defer blocker.Rollback(context.Background())
		lockKey := session.ID + ":" + hex.EncodeToString(publicHash("isolated-participant-key-123456"))
		if _, lockErr = blocker.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, lockKey); lockErr != nil {
			t.Fatal(lockErr)
		}
		type publicStartResult struct {
			attempt assessment.PublicAttempt
			err     error
		}
		starts := make(chan publicStartResult, 2)
		for i := 0; i < 2; i++ {
			go func() {
				attempt, startErr := repo.StartPublic(ctx, publicCode, "isolated-participant-key-123456", "isolated-concurrent-start-key-123456")
				starts <- publicStartResult{attempt, startErr}
			}()
		}
		deadline := time.Now().Add(10 * time.Second)
		for {
			var waiting int
			if lockErr = db.QueryRow(ctx, `SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE l.locktype='advisory' AND NOT l.granted AND a.datname=current_database()`).Scan(&waiting); lockErr != nil {
				t.Fatal(lockErr)
			}
			if waiting >= 2 {
				break
			}
			if time.Now().After(deadline) {
				t.Fatalf("public starts did not both reach the advisory lock: %d", waiting)
			}
			time.Sleep(50 * time.Millisecond)
		}
		if lockErr = blocker.Commit(ctx); lockErr != nil {
			t.Fatal(lockErr)
		}
		first, second := <-starts, <-starts
		if first.err != nil || second.err != nil || first.attempt.ID == "" || first.attempt.ID != second.attempt.ID {
			t.Fatalf("concurrent public starts: first=%+v second=%+v", first, second)
		}
		if _, startErr := repo.StartPublic(ctx, publicCode+"-other", "isolated-participant-key-123456", "isolated-concurrent-start-key-123456"); !errors.Is(startErr, assessment.ErrConflict) {
			t.Fatalf("public start key reused for a different code: %v", startErr)
		}
	}
	router := chi.NewRouter()
	router.Mount("/api/v1/auth", identityhttp.New(auth, false, identityhttp.Options{Admin: adminService}))

	router.Mount("/api/v1/assessment-attempts", assessmenthttp.NewAttempts(attempts, auth, assessmentapp.NewSelfQuizService(repo)))
	router.Mount("/api/v1/assessment-assignments", assessmenthttp.NewAssignments(assessmentapp.NewAssignmentService(repo), auth))
	learningService := learningapp.NewService(learningpg.New(db), questionapp.NewService(questionpg.New(db, operationspg.NewAuditWriter())))
	router.Mount("/api/v1/review", learninghttp.NewReview(learningService, auth))
	router.Mount("/api/v1/mastery", learninghttp.NewMasteryWithGoals(learningService, learningapp.NewMasteryGoalService(learningpg.New(db), taxonomypg.New(db)), auth))
	router.Mount("/api/v1/reports", reportinghttp.New(reportingapp.NewService(reportingpg.NewReportRepository(db)), auth))
	aiService := aiapp.NewService(aipg.New(db, operationspg.NewAuditWriter()), learningpg.New(db), questionpg.New(db, operationspg.NewAuditWriter()), nil, aiapp.Config{})
	aiService.SetResultReviewReader(repo)
	router.Mount("/api/v1/ai", aihttp.New(aiService, auth))
	contentRepo := contentpg.New(db, operationspg.NewAuditWriter())
	questionRepo := questionpg.New(db, operationspg.NewAuditWriter())
	questionService := questionapp.NewService(questionRepo)
	if os.Getenv("PREPARED_STAFF_AUTHORING") == "1" {
		questionService = questionapp.NewServiceWithAuthorScope(questionRepo, contentRepo).WithReviewerScope(contentRepo)
	}
	if os.Getenv("PREPARED_SCHOOL_AUTHORING") == "1" {
		orgRepo := orgpg.New(db, operationspg.NewAuditWriter())
		orgService := orgapp.NewServiceWithOptions(orgRepo, orgapp.ServiceOptions{PlatformTrainerResolver: contentRepo})
		router.Mount("/api/v1/schools", orghttp.New(orgService, auth))
		router.Mount("/api/school-access", orghttp.NewLegacy(orgService, auth))
		questionService = questionapp.NewServiceWithAuthorScope(questionRepo, contentapp.NewCombinedAuthorScope(contentRepo, orgRepo)).WithReviewerScope(contentRepo)
	}
	router.Mount("/api/v1/questions", questionhttp.New(questionService, auth))
	router.Mount("/api/v1/public-assessments", assessmenthttp.NewPublicSessions(sessions))
	if os.Getenv("PREPARED_FULL_MOCK_PROFILE") == "1" || os.Getenv("PREPARED_BANK_FILTERS") == "1" || os.Getenv("PREPARED_FOUNDATION_BANK_FILTERS") == "1" || os.Getenv("PREPARED_SUBJECT_MOCKS") == "1" {
		router.Handle("/api/v1/public/mock-exams", assessmentcatalog.NewHandler(assessmentcatalog.NewService(assessmentcatalog.NewPostgres(db))))
	}
	router.Mount("/api/v1/taxonomy", taxonomyhttp.New(taxonomyapp.NewService(taxonomypg.New(db)), auth))
	contentService := contentapp.NewService(contentRepo)
	if os.Getenv("PREPARED_SKILL_FOLLOWUP") == "1" {
		contentService.WithMediaPresigner(preparedBrowserMediaPresigner{})
	}
	if os.Getenv("PREPARED_STAFF_AUTHORING") == "1" || os.Getenv("PREPARED_SCHOOL_AUTHORING") == "1" || os.Getenv("PREPARED_FULL_MOCK_PROFILE") == "1" {
		router.Mount("/api/v1/content", contenthttp.NewManagement(contentService, auth, contentapp.NewFontService(contentRepo)))
	}
	placementService := assessmentapp.NewPlacementService(repo, defs, contentRepo).WithCoursePlacementAuthority(contentService)
	if os.Getenv("PREPARED_MODE_GUARD") == "1" || os.Getenv("PREPARED_FOUNDATION_BANK_FILTERS") == "1" || os.Getenv("PREPARED_SUBJECT_MOCKS") == "1" {
		commerceRepo := commercepg.New(db, operationspg.NewAuditWriter())
		commerceService := commerceapp.NewService(commerceRepo, contentRepo, taxonomypg.New(db), nil)
		placementService = assessmentapp.NewPlacementServiceWithCommerce(repo, defs, contentRepo, commerceService).WithCoursePlacementAuthority(contentService)
		if os.Getenv("PREPARED_SUBJECT_MOCKS") == "1" {
			var otherID string
			if e := db.QueryRow(ctx, "SELECT id::text FROM users WHERE email='prepared-other@example.invalid'").Scan(&otherID); e != nil {
				t.Fatal(e)
			}
			product, e := commerceService.CreateProduct(ctx, adminUser, commerce.ProductWrite{Code: "LIVE-MATERIAL-MOCK-PACKAGE", ProductType: commerce.ProductPackage, Name: "باقة محاكي مادة تجريبية", Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 1000, Currency: "SAR", IsVisible: true, Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeSubject, SubjectID: "00000000-0000-4000-8000-000000000004", ContentType: commerce.ContentMockExams}}}})
			if e != nil {
				t.Fatal(e)
			}
			if _, e = commerceService.GrantManual(ctx, adminUser, commerce.EntitlementGrant{SubjectType: commerce.SubjectUser, UserID: otherID, ProductID: product.ID, IdempotencyKey: "material-mock-isolated-grant"}); e != nil {
				t.Fatal(e)
			}
		}
		if os.Getenv("PREPARED_FOUNDATION_BANK_FILTERS") == "1" {
			var otherID string
			if e := db.QueryRow(ctx, "SELECT id::text FROM users WHERE email='prepared-other@example.invalid'").Scan(&otherID); e != nil {
				t.Fatal(e)
			}
			product, e := commerceService.CreateProduct(ctx, adminUser, commerce.ProductWrite{Code: "LIVE-FOUNDATION-BANK-PACKAGE", ProductType: commerce.ProductPackage, Name: "باقة تأسيس اختبارية", Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 1000, Currency: "SAR", IsVisible: true, Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeSubject, SubjectID: "00000000-0000-4000-8000-000000000004", ContentType: commerce.ContentFoundation}}}})
			if e != nil {
				t.Fatal(e)
			}
			if _, e = commerceService.GrantManual(ctx, adminUser, commerce.EntitlementGrant{SubjectType: commerce.SubjectUser, UserID: otherID, ProductID: product.ID, IdempotencyKey: "foundation-bank-isolated-grant"}); e != nil {
				t.Fatal(e)
			}
		}
	}
	packageID := ""
	if os.Getenv("PREPARED_COURSE_PURCHASE") == "1" {
		commerceRepo := commercepg.New(db, operationspg.NewAuditWriter())
		commerceService := commerceapp.NewService(commerceRepo, contentRepo, taxonomypg.New(db), nil)
		product, createErr := commerceService.CreateProduct(ctx, adminUser, commerce.ProductWrite{Code: "LIVE-COURSE-PACKAGE", ProductType: commerce.ProductPackage, Name: "باقة الدورات التجريبية", Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 1200, Currency: "SAR", IsVisible: true, Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeSubject, SubjectID: "00000000-0000-4000-8000-000000000004", ContentType: commerce.ContentCourses}}}})
		if createErr != nil {
			t.Fatalf("create browser package: %v", createErr)
		}
		packageID = product.ID
		checkout := commerceapp.NewCheckoutService(commerceRepo, commerce.CheckoutPolicy{GatewayMode: commerce.GatewayManualReview, ProviderCode: "manual"}, contentRepo)
		access := commerceapp.NewAccessService(commerceRepo, commerceRepo, nil)
		router.Mount("/api/v1/commerce", commercehttp.NewWithAccess(commerceService, checkout, access, auth, nil))
		contentService = contentapp.NewServiceWithAuthorScope(contentRepo, contentRepo, commerceService)
		placementService = assessmentapp.NewPlacementServiceWithCommerce(repo, defs, contentRepo, commerceService).WithCoursePlacementAuthority(contentService)
	}
	if os.Getenv("PREPARED_LEARNER_CHOICE_GRID") == "1" {
		contentService.WithMediaPresigner(learnerChoiceGridMedia{})
	}

	router.Mount("/api/v1/learning-spaces", contenthttp.NewLearningSpaces(contentService, auth))
	router.Mount("/api/v1/learning-progress", learninghttp.NewLessonProgress(learningapp.NewLessonProgressService(learningpg.New(db), contentRepo, contentService), auth))
	router.Mount("/api/v1/learning/navigation-preferences", navigation.NewHandler(navigation.NewService(navigation.NewPostgres(db)), auth))
	router.Mount("/api/v1/assessment-placements", assessmenthttp.NewPlacements(placementService, auth))
	router.Mount("/api/v1/assessments", assessmenthttp.NewWithDistribution(defs, auth, assessmentapp.NewAssignmentService(repo), placementService, attempts))
	if os.Getenv("PREPARED_MODE_GUARD") == "1" {
		const path = "00000000-0000-4000-8000-000000000003"
		const subject = "00000000-0000-4000-8000-000000000004"
		const practice = "00000000-0000-0000-0000-000000000026"
		// A former permissive deployment may contain incompatible visible rows.
		_, err = db.Exec(ctx, `INSERT INTO assessment_learning_placements(id,assessment_id,assessment_version,slot,path_id,subject_id,is_visible) VALUES
		  ('00000000-0000-0000-0000-000000000099',$1::uuid,1,'training',$2::uuid,$3::uuid,true),
		  ('00000000-0000-0000-0000-000000000098',$4::uuid,1,'tests',$2::uuid,$3::uuid,true)`, created.ID, path, subject, practice)
		if err != nil {
			t.Fatal(err)
		}
		_, err = db.Exec(ctx, `INSERT INTO assessment_learning_placements(id,assessment_id,assessment_version,slot,path_id,subject_id,topic_id,is_visible) VALUES
		  ('00000000-0000-0000-0000-000000000096',$1::uuid,1,'foundation',$2::uuid,$3::uuid,'00000000-0000-0000-0000-000000000022',true)`, created.ID, path, subject)
		if err != nil {
			t.Fatal(err)
		}
	}
	server := httptest.NewServer(router)
	defer func() {
		server.CloseClientConnections()
		closePreparedBrowserResource(server.Close)
	}()
	webDir, err := filepath.Abs("../../../../apps/web")
	if err != nil {
		t.Fatal(err)
	}
	// Optional bounded manual inspection on the same disposable fixture.
	if stopFile := os.Getenv("PREPARED_MANUAL_STOP_FILE"); stopFile != "" {
		webPort := os.Getenv("PREPARED_QUIZ_E2E_PORT")
		if webPort == "" {
			webPort = "4268"
		}
		web := exec.CommandContext(ctx, "node", "node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", webPort, "--strictPort")
		web.Dir = webDir
		web.Env = append(os.Environ(), "E2E_API_TARGET="+server.URL)
		if err = web.Start(); err != nil {
			t.Fatal(err)
		}
		defer func() { _ = web.Process.Kill(); _ = web.Wait() }()
		t.Logf("manual browser fixture listening on 127.0.0.1:%s; stop file %s", webPort, stopFile)
		timer := time.NewTimer(4 * time.Minute)
		defer timer.Stop()
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			case <-timer.C:
				t.Fatal("manual browser fixture timed out")
			case <-ticker.C:
				if _, statErr := os.Stat(stopFile); statErr == nil {
					return
				} else if !os.IsNotExist(statErr) {
					t.Fatal(statErr)
				}
			}
		}
	}
	spec := "prepared-quiz-live.spec.ts"
	if os.Getenv("PREPARED_FOUNDATION_BANK_FILTERS") == "1" {
		spec = "foundation-bank-live.spec.ts"
	}
	args := []string{"node_modules/@playwright/test/cli.js", "test", spec, "--config=tests/e2e/prepared-quiz-live.config.ts", "--project=chromium", "--workers=1"}
	if filter := os.Getenv("PREPARED_QUIZ_TEST_FILTER"); filter != "" {
		args = append(args, "--grep", filter)
	}
	command := exec.CommandContext(ctx, "node", args...)
	command.Dir = webDir
	webPort := os.Getenv("PREPARED_QUIZ_E2E_PORT")
	if webPort == "" {
		webPort = "4268"
	}
	command.Env = append(os.Environ(), "CI=1", "PREPARED_QUIZ_LIVE=1", "E2E_WEB_PORT="+webPort, "E2E_API_TARGET="+server.URL, "PREPARED_ASSESSMENT_ID="+created.ID, "PREPARED_PACKAGE_ID="+packageID, "PREPARED_MOCK_ID="+mock.ID, "PREPARED_PUBLIC_CODE="+publicCode, "PREPARED_PASSWORD="+password, "PREPARED_ADMIN_EMAIL=prepared-admin@example.invalid", "PREPARED_OWNER_EMAIL=prepared-owner@example.invalid", "PREPARED_OTHER_EMAIL=prepared-other@example.invalid")
	var courseBankQuestionCount int
	if os.Getenv("PREPARED_COURSE_BANK_REUSE") == "1" {
		if e := db.QueryRow(ctx, "SELECT count(*)::int FROM questions").Scan(&courseBankQuestionCount); e != nil {
			t.Fatal(e)
		}
	}
	output, err := command.CombinedOutput()
	if err != nil {
		t.Fatalf("prepared live browser: %v\n%s", err, output)
	}
	t.Logf("prepared live browser: %s", output)
	if os.Getenv("PREPARED_STAFF_CONTINUOUS") == "1" {
		// Archive-only bulk removal: both selected questions stay stored as
		// archived with versions, options, taxonomy and the assessment pin.
		var counts bulkArchivePersistence
		err = db.QueryRow(ctx, `SELECT
(SELECT COUNT(*) FROM questions WHERE id='00000000-0000-4000-8000-000000005001' AND workflow_status='archived'),
(SELECT COUNT(*) FROM question_versions WHERE question_id='00000000-0000-4000-8000-000000005001'),
(SELECT COUNT(*) FROM question_options WHERE question_id='00000000-0000-4000-8000-000000005001'),
(SELECT COUNT(*) FROM question_skill_links WHERE question_id='00000000-0000-4000-8000-000000005001'),
(SELECT COUNT(*) FROM question_version_taxonomy WHERE question_id='00000000-0000-4000-8000-000000005001'),
(SELECT COUNT(*) FROM question_version_taxonomy_skills WHERE question_id='00000000-0000-4000-8000-000000005001'),
(SELECT COUNT(*) FROM questions WHERE id='00000000-0000-0000-0000-000000000005' AND workflow_status='archived'),
(SELECT COUNT(*) FROM assessment_version_questions WHERE question_id='00000000-0000-0000-0000-000000000005')`).Scan(&counts.archived, &counts.revisions, &counts.options, &counts.currentSkills, &counts.history, &counts.historySkills, &counts.linkedArchived, &counts.pinned)
		markers, markerErr := bulkArchiveSuccessMarkers(counts, err)
		if markerErr != nil {
			t.Fatal(markerErr)
		}
		for _, marker := range markers {
			t.Log(marker)
		}
	}

	if os.Getenv("PREPARED_RESULT_ACTION_AUDIT") == "1" {
		var selfCount, selected, requested, unrelated, direct, assigned, placed, stale, other int
		err = db.QueryRow(ctx, `
WITH learner AS (SELECT id FROM users WHERE email='prepared-owner@example.invalid')
SELECT
 (SELECT count(*) FROM assessment_attempts a,learner l WHERE a.student_id=l.id AND a.attempt_kind='self'),
 (SELECT count(*) FROM self_quiz_questions q JOIN assessment_attempts a ON a.id=q.attempt_id JOIN learner l ON l.id=a.student_id),
 (SELECT COALESCE(sum(s.question_count),0) FROM self_quiz_settings s JOIN assessment_attempts a ON a.id=s.attempt_id JOIN learner l ON l.id=a.student_id),
 (SELECT count(*) FROM self_quiz_questions WHERE question_id='00000000-0000-4000-8000-000000000205'),
 (SELECT count(*) FROM assessment_attempts a,learner l WHERE a.student_id=l.id AND a.assessment_id=$1::uuid AND a.assignment_id IS NULL AND a.session_id IS NULL AND a.placement_id IS NULL),
 (SELECT count(*) FROM assessment_attempts a,learner l WHERE a.student_id=l.id AND a.assessment_id=$1::uuid AND a.assignment_id IS NOT NULL),
 (SELECT count(*) FROM assessment_attempts a,learner l WHERE a.student_id=l.id AND a.assessment_id='00000000-0000-0000-0000-000000000026' AND a.placement_id IS NOT NULL),
 (SELECT count(*) FROM assessment_attempts a WHERE a.assessment_id=$2::uuid AND a.assessment_version=2),
 (SELECT count(*) FROM assessment_attempts a JOIN users u ON a.student_id=u.id WHERE u.email='prepared-other@example.invalid' AND a.attempt_kind='self')`, created.ID, mock.ID).Scan(&selfCount, &selected, &requested, &unrelated, &direct, &assigned, &placed, &stale, &other)
		if err != nil || selfCount != 1 || selected != 3 || requested != 3 || unrelated != 0 || direct != 2 || assigned != 1 || placed != 1 || stale != 0 || other != 2 {
			t.Fatalf("result persistence: %d/%d/%d/%d/%d/%d/%d/%d/%d %v", selfCount, selected, requested, unrelated, direct, assigned, placed, stale, other, err)
		}
		t.Log("genuine result action persistence: one exact remedial attempt, separate scopes, no stale new version and two uncertain sample identities")
	}

	if os.Getenv("PREPARED_COURSE_BANK_REUSE") == "1" {
		verifyCourseBankReuse(t, ctx, db, courseBankQuestionCount)
	}
	if os.Getenv("PREPARED_FOUNDATION_BANK_FILTERS") == "1" {
		verifyFoundationBankMigrationRoundTrip(t, ctx, db)
	}
	if os.Getenv("PREPARED_QUESTION_NOTES") == "1" && os.Getenv("PREPARED_QUESTION_NOTES_BASELINE") != "1" {
		const qid = "00000000-0000-0000-0000-000000000005"
		var count, version, unchangedScores int
		err = db.QueryRow(ctx, `SELECT count(*)::int,COALESCE(min(question_version),0) FROM assessment_question_notes WHERE question_id=$1::uuid`, qid).Scan(&count, &version)
		if err != nil || count != 2 || version != 1 {
			t.Fatalf("expected two persisted notes pinned to v1 (count=%d, version=%d, err=%v)", count, version, err)
		}
		err = db.QueryRow(ctx, `SELECT count(*)::int FROM assessment_results WHERE assessment_id=$1::uuid AND score IN (0,100)`, created.ID).Scan(&unchangedScores)
		if err != nil || unchangedScores != 2 {
			t.Fatalf("original results changed: %d, %v", unchangedScores, err)
		}
		// Another published version and assessment remain an independent group.
		_, err = db.Exec(ctx, `
		  INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
		  VALUES ('00000000-0000-0000-0000-000000000005',2,'mcq','صياغة جديدة',0);
		  INSERT INTO question_options(question_id,version,option_index,option_text)
		  VALUES ('00000000-0000-0000-0000-000000000005',2,0,'نعم'),('00000000-0000-0000-0000-000000000005',2,1,'لا');
		  UPDATE questions SET current_version=2,published_version=2 WHERE id='00000000-0000-0000-0000-000000000005';`)
		if err != nil {
			t.Fatal(err)
		}
		next, err := defs.Create(ctx, adminUser, assessment.Write{
			Code: "LIVE-NOTE-V2", OwnerType: assessment.OwnerPlatform, IsVisible: true,
			Version:   assessment.Version{Title: "اختبار النسخة الجديدة", PathID: "00000000-0000-4000-8000-000000000003", SubjectID: "00000000-0000-4000-8000-000000000004", Kind: assessment.KindNormal, NormalMode: assessment.ModeExam, OptionLayout: "auto", ShowResultsReport: true, AllowQuestionReview: true, MaxAttempts: 3, Presentation: []byte(`{}`)},
			Questions: []assessment.QuestionPlacement{{QuestionID: qid, QuestionVersion: 2, Points: 1}},
		})
		if err != nil {
			t.Fatal(err)
		}
		for _, status := range []assessment.WorkflowStatus{assessment.WorkflowPendingReview, assessment.WorkflowApproved} {
			next, err = defs.SetWorkflow(ctx, adminUser, next.ID, next.Revision, status, "")
			if err != nil {
				t.Fatal(err)
			}
		}
		next, err = defs.SetPublication(ctx, adminUser, next.ID, next.Revision, true)
		if err != nil {
			t.Fatal(err)
		}
		var studentID string
		if err = db.QueryRow(ctx, `SELECT id::text FROM users WHERE email='prepared-owner@example.invalid'`).Scan(&studentID); err != nil {
			t.Fatal(err)
		}
		attempt, err := repo.Start(ctx, studentID, next.ID, "note-v2-start")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = repo.Submit(ctx, studentID, attempt.ID, "note-v2-submit"); err != nil {
			t.Fatal(err)
		}
		if err = repo.SaveQuestionNote(ctx, studentID, attempt.ID, qid, "بلاغ النسخة الثانية"); err != nil {
			t.Fatal(err)
		}
		groups, more, err := repo.ListQuestionNoteGroups(ctx, 1)
		if err != nil || more || len(groups) != 2 {
			t.Fatalf("expected two version groups: %+v, %v", groups, err)
		}
		if groups[0].QuestionVersion != 2 || groups[0].NoteCount != 1 || groups[1].QuestionVersion != 1 || groups[1].CurrentVersion != 2 || groups[1].NoteCount != 2 || groups[1].Stem == "صياغة جديدة" {
			t.Fatalf("version groups not isolated: %+v", groups)
		}
		detail, _, err := repo.ListQuestionNoteDetails(ctx, qid, 2, 1)
		if err != nil || len(detail) != 1 || detail[0].AssessmentTitle != "اختبار النسخة الجديدة" {
			t.Fatalf("new version source: %+v, %v", detail, err)
		}
		down, err := os.ReadFile("../../../../migrations/000101_assessment_question_note_groups.down.sql")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(down)); err == nil {
			t.Fatal("rollback silently deleted review state")
		}
		// Test a preexisting-note backfill and empty-state rollback in a transaction
		// that is never committed; original persisted reports remain unchanged.
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		if _, err = tx.Exec(ctx, `DELETE FROM assessment_question_note_groups`); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, string(down)); err != nil {
			t.Fatalf("empty rollback: %v", err)
		}
		up, err := os.ReadFile("../../../../migrations/000101_assessment_question_note_groups.up.sql")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, string(up)); err != nil {
			t.Fatalf("backfill: %v", err)
		}
		if err = tx.QueryRow(ctx, `SELECT count(*)::int FROM assessment_question_note_groups WHERE status='new'`).Scan(&count); err != nil || count != 2 {
			t.Fatalf("backfilled group count: %d, %v", count, err)
		}
		if err = tx.Rollback(ctx); err != nil {
			t.Fatal(err)
		}
		t.Log("genuine PostgreSQL question note groups: immutable version and source title isolation, historical grade retention, populated down blocked and backfill verified")
	}

	if os.Getenv("PREPARED_LEARNER_CHOICE_GRID") == "1" {
		var reviewAnswers, lessonAnswers int
		err = db.QueryRow(ctx, `SELECT
 (SELECT count(*) FROM review_answer_submissions WHERE question_id='00000000-0000-0000-0000-000000000005' AND selected_option_index=0 AND is_correct),
 (SELECT count(*) FROM lesson_checkpoint_results WHERE course_id='00000000-0000-0000-0000-000000000091' AND lesson_id='00000000-0000-0000-0000-000000000093' AND question_id='speed-choice-grid' AND passed)`).Scan(&reviewAnswers, &lessonAnswers)
		// A filtered run only exercises the journey it selected.
		filter := os.Getenv("PREPARED_QUIZ_TEST_FILTER")
		expectReview := filter == "" || strings.Contains(filter, "saved library")
		expectLesson := filter == "" || strings.Contains(filter, "in-video")
		if err != nil || (expectReview && reviewAnswers != 1) || (expectLesson && lessonAnswers != 1) {
			t.Fatalf("learner grid should preserve persistence (review=%d, video=%d, err=%v)", reviewAnswers, lessonAnswers, err)
		}
	}

	if os.Getenv("PREPARED_SKILL_VERSION_TEST") == "1" {
		var results, evidence, originalLinks, replacementLinks int
		if err := db.QueryRow(ctx, `
			SELECT count(DISTINCT r.attempt_id),count(DISTINCT e.id),
			       count(s.skill_id) FILTER (WHERE s.skill_id='00000000-0000-0000-0000-000000000021'),
			       count(s.skill_id) FILTER (WHERE s.skill_id='00000000-0000-0000-0000-000000000097')
			FROM assessment_results r
			LEFT JOIN mastery_evidence e ON e.source_attempt_id=r.attempt_id
			LEFT JOIN mastery_evidence_skills s ON s.evidence_id=e.id
			WHERE r.assessment_id=$1::uuid
		`, created.ID).Scan(&results, &evidence, &originalLinks, &replacementLinks); err != nil {
			t.Fatal(err)
		}
		if results != 1 || evidence != 1 || originalLinks != 1 || replacementLinks != 0 {
			t.Fatalf("results=%d evidence=%d original links=%d replacement links=%d", results, evidence, originalLinks, replacementLinks)
		}
	}
}

// Windows may retain child processes or blocked connections after a failed
// browser launch. Bound test cleanup so it cannot hang indefinitely.
func closePreparedBrowserResource(closeFn func()) {
	done := make(chan struct{})
	go func() { closeFn(); close(done) }()
	select {
	case <-done:
	case <-time.After(15 * time.Second):
	}
}
