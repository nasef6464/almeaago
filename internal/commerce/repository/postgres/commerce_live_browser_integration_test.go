package postgres

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessmentpg "github.com/nasef6464/almeaago/internal/assessment/repository/postgres"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	commercehttp "github.com/nasef6464/almeaago/internal/commerce/transport/http"
	communicationapp "github.com/nasef6464/almeaago/internal/communication/application"
	communicationpg "github.com/nasef6464/almeaago/internal/communication/repository/postgres"
	communicationhttp "github.com/nasef6464/almeaago/internal/communication/transport/http"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	contenthttp "github.com/nasef6464/almeaago/internal/content/transport/http"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitypg "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	identityhttp "github.com/nasef6464/almeaago/internal/identity/transport/http"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	navigation "github.com/nasef6464/almeaago/internal/learning/navigation"
	learningpg "github.com/nasef6464/almeaago/internal/learning/repository/postgres"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	"github.com/nasef6464/almeaago/internal/media/provider/r2"
	mediapg "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	organizationshttp "github.com/nasef6464/almeaago/internal/organizations/transport/http"
	"github.com/nasef6464/almeaago/internal/platform/httpserver"
	"github.com/nasef6464/almeaago/internal/platform/security"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	questionpg "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
	taxonomyapp "github.com/nasef6464/almeaago/internal/taxonomy/application"
	taxonomy "github.com/nasef6464/almeaago/internal/taxonomy/domain"
	taxonomypg "github.com/nasef6464/almeaago/internal/taxonomy/repository/postgres"
	taxonomyhttp "github.com/nasef6464/almeaago/internal/taxonomy/transport/http"
)

// TestCommerceLiveBrowserJourneyPostgres mounts real Go HTTP handlers backed by an
// isolated PostgreSQL schema and runs the zero-mock Playwright suite tests/e2e/commerce-live.spec.ts.
func TestCommerceLiveBrowserJourneyPostgres(t *testing.T) {
	dsn := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if dsn == "" || os.Getenv("COMMERCE_BROWSER_E2E") != "1" {
		t.Skip("COMMERCE_JOURNEY_TEST_DATABASE_URL and COMMERCE_BROWSER_E2E=1 required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Minute)
	defer cancel()

	adminDB, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(adminDB.Close)

	var extension bool
	if err = adminDB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_trgm')`).Scan(&extension); err != nil || !extension {
		t.Fatalf("isolated database must provision pg_trgm: %v", err)
	}

	schema := fmt.Sprintf("commerce_live_%d", time.Now().UnixNano())
	if _, err = adminDB.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanup, done := context.WithTimeout(context.Background(), 15*time.Second)
		defer done()
		if _, err := adminDB.Exec(cleanup, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Logf("isolated schema cleanup: %v", err)
		}
	})

	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	cfg.MaxConns = 10
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)

	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(files)
	if len(files) == 0 {
		t.Fatal("no migrations found")
	}
	for _, name := range files {
		raw, err := os.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(raw)); err != nil {
			t.Fatalf("migration %s: %v", filepath.Base(name), err)
		}
	}

	audit := operationspg.NewAuditWriter()
	identityRepo := identitypg.New(db)
	auth := identityapp.NewService(identityRepo)
	password := rand.Text() + "Aa9!"
	hash, err := security.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}

	adminUser, err := identityRepo.CreateUser(ctx, "مدير المتجر", "admin-"+schema+"@example.invalid", hash, identity.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	student1, err := identityRepo.CreateUser(ctx, "طالب المشتريات", "student1-"+schema+"@example.invalid", hash, identity.RoleStudent)
	if err != nil {
		t.Fatal(err)
	}
	student2, err := identityRepo.CreateUser(ctx, "طالب معزول", "student2-"+schema+"@example.invalid", hash, identity.RoleStudent)
	if err != nil {
		t.Fatal(err)
	}

	taxRepo := taxonomypg.New(db)
	taxService := taxonomyapp.NewService(taxRepo)
	p, err := taxService.CreatePath(ctx, adminUser, taxonomy.PathWrite{Code: "qudrat-" + schema, Name: "قدرات", SortOrder: 0})
	if err != nil {
		t.Fatal(err)
	}
	subj, err := taxService.CreateSubject(ctx, adminUser, taxonomy.SubjectWrite{PathID: p.ID, Code: "quant", Name: "كمي", SortOrder: 0})
	if err != nil {
		t.Fatal(err)
	}

	var courseID, moduleID, previewLessonID, paidLessonID string
	if err = db.QueryRow(ctx, `
		INSERT INTO courses(path_id,subject_id,title,description,workflow_status,is_published,is_visible,owner_type,created_by,approved_by,approved_at,published_by,published_at,presentation)
		VALUES($1::uuid,$2::uuid,'دورة الكمي الحية','دورة اختبار التجارة الحي','approved',true,true,'platform',$3::uuid,$3::uuid,now(),$3::uuid,now(),'{"price":120}'::jsonb)
		RETURNING id::text
	`, p.ID, subj.ID, adminUser.ID).Scan(&courseID); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(ctx, `
		INSERT INTO course_modules(course_id,title,description,sort_order,status)
		VALUES($1::uuid,'الوحدة الأولى','أساسيات',1,'active')
		RETURNING id::text
	`, courseID).Scan(&moduleID); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(ctx, `
		INSERT INTO lessons(path_id,subject_id,title,description,lesson_type,content_text,workflow_status,is_visible,is_locked,owner_type,created_by,approved_by,approved_at)
		VALUES($1::uuid,$2::uuid,'معاينة مجانية حية','تمهيد','text','محتوى المعاينة المجانية الحي','approved',true,false,'platform',$3::uuid,$3::uuid,now())
		RETURNING id::text
	`, p.ID, subj.ID, adminUser.ID).Scan(&previewLessonID); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(ctx, `
		INSERT INTO lessons(path_id,subject_id,title,description,lesson_type,content_text,workflow_status,is_visible,is_locked,owner_type,created_by,approved_by,approved_at)
		VALUES($1::uuid,$2::uuid,'الدرس المدفوع الحي','درس خاص بالمشتركين','text','محتوى الدرس المدفوع الحي','approved',true,false,'platform',$3::uuid,$3::uuid,now())
		RETURNING id::text
	`, p.ID, subj.ID, adminUser.ID).Scan(&paidLessonID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
		INSERT INTO course_lessons(module_id,lesson_id,is_preview,sort_order)
		VALUES($1::uuid,$2::uuid,true,1),($1::uuid,$3::uuid,false,2)
	`, moduleID, previewLessonID, paidLessonID); err != nil {
		t.Fatal(err)
	}

	contentRepo := contentpg.New(db, audit)
	orgRepo := orgpg.New(db, audit, identityRepo)
	commerceRepo := New(db, audit, orgRepo)
	commerceService := commerceapp.NewService(commerceRepo, contentRepo, taxRepo, orgRepo)

	courseProduct, err := commerceService.CreateProduct(ctx, adminUser, commerce.ProductWrite{
		Code:        "COURSE-LIVE-" + schema,
		ProductType: commerce.ProductCourse,
		Name:        "دورة الكمي الحية",
		Description: "وصول لدورة الكمي الحية",
		Status:      commerce.ProductActive,
		AccessMode:  commerce.AccessPaid,
		PriceMinor:  12000,
		Currency:    "SAR",
		CourseID:    courseID,
		IsVisible:   true,
	})
	if err != nil {
		t.Fatal(err)
	}

	// An ordinary non-preview lesson in a separate free product proves that
	// guest viewing is not limited to explicit previews of paid courses.
	var freeCourseID, freeModuleID, freeLessonID string
	if err = db.QueryRow(ctx, `
		INSERT INTO courses(path_id,subject_id,title,description,workflow_status,is_published,is_visible,owner_type,created_by,approved_by,approved_at,published_by,published_at)
		VALUES($1::uuid,$2::uuid,'دورة مجانية حية','اختبار المشاهدة العامة','approved',true,true,'platform',$3::uuid,$3::uuid,now(),$3::uuid,now())
		RETURNING id::text
	`, p.ID, subj.ID, adminUser.ID).Scan(&freeCourseID); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(ctx, `
		INSERT INTO course_modules(course_id,title,description,sort_order,status)
		VALUES($1::uuid,'الوحدة المجانية','أساسيات',1,'active') RETURNING id::text
	`, freeCourseID).Scan(&freeModuleID); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(ctx, `
		INSERT INTO lessons(path_id,subject_id,title,description,lesson_type,content_text,workflow_status,is_visible,is_locked,owner_type,created_by,approved_by,approved_at)
		VALUES($1::uuid,$2::uuid,'درس مجاني كامل','شرح عام','text','محتوى الدرس المجاني الكامل','approved',true,false,'platform',$3::uuid,$3::uuid,now()) RETURNING id::text
	`, p.ID, subj.ID, adminUser.ID).Scan(&freeLessonID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO course_lessons(module_id,lesson_id,is_preview,sort_order) VALUES($1::uuid,$2::uuid,false,1)`, freeModuleID, freeLessonID); err != nil {
		t.Fatal(err)
	}
	if _, err = commerceService.CreateProduct(ctx, adminUser, commerce.ProductWrite{
		Code:        "FREE-LIVE-" + schema,
		ProductType: commerce.ProductCourse,
		Name:        "دورة مجانية حية",
		Status:      commerce.ProductActive,
		AccessMode:  commerce.AccessFree,
		PriceMinor:  0,
		Currency:    "SAR",
		CourseID:    freeCourseID,
		IsVisible:   true,
	}); err != nil {
		t.Fatal(err)
	}

	var freeVideoID, checkpointTopicID string
	var videoMedia *mediaapp.Service
	var videoReads atomic.Int64
	if os.Getenv("COMMERCE_PUBLIC_COURSE_ONLY") == "1" {
		// Use the generated WebM through the real private-asset signer.
		// The loopback object store is a test boundary, not a live R2 bucket.
		videoBytes, err := os.ReadFile("../../../../apps/web/public/course-test-fixture.webm")
		if err != nil || len(videoBytes) == 0 {
			t.Fatalf("missing generated video fixture: %v", err)
		}
		objectKey := "courses/videos/v1/" + schema + "/course-test-fixture.webm"
		var expectedQuery string
		store := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
				return
			}
			if r.URL.Path != "/private-test/"+objectKey || expectedQuery == "" || r.URL.Query().Encode() != expectedQuery {
				http.Error(w, "private video", http.StatusForbidden)
				return
			}
			w.Header().Set("Content-Type", "video/webm")
			w.Header().Set("Cache-Control", "private, no-store")
			if r.Method == http.MethodGet {
				videoReads.Add(1)
			}
			http.ServeContent(w, r, "course-test-fixture.webm", time.Time{}, bytes.NewReader(videoBytes))
		}))
		endpoint := "http://" + store.Listener.Addr().String()
		clock := time.Now().UTC()
		provider := r2.New(r2.Config{
			AccountID:       "fixture",
			Bucket:          "public-test",
			PrivateBucket:   "private-test",
			PublicBaseURL:   endpoint + "/public-test",
			Endpoint:        endpoint,
			AccessKeyID:     rand.Text(),
			SecretAccessKey: rand.Text() + rand.Text(),
			Clock:           func() time.Time { return clock },
		})
		signed, err := provider.PresignGet(objectKey, 15*time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		signedURL, err := url.Parse(signed)
		if err != nil || signedURL.Query().Get("X-Amz-Signature") == "" || signedURL.Path != "/private-test/"+objectKey {
			t.Fatalf("invalid signed fixture URL: %v", err)
		}
		expectedQuery = signedURL.Query().Encode()
		store.Start()
		t.Cleanup(store.Close)
		unsigned, err := store.Client().Get(endpoint + "/private-test/" + objectKey)
		if err != nil {
			t.Fatal(err)
		}
		unsigned.Body.Close()
		if unsigned.StatusCode != http.StatusForbidden {
			t.Fatalf("unsigned video returned %d", unsigned.StatusCode)
		}
		var assetID string
		if err = db.QueryRow(ctx, `
			INSERT INTO assets(object_key,mime_type,size_bytes,sha256,status,created_by,verified_at)
			VALUES($1,'video/webm',$2,$3,'active',$4::uuid,now()) RETURNING id::text
		`, objectKey, len(videoBytes), fmt.Sprintf("%x", sha256.Sum256(videoBytes)), adminUser.ID).Scan(&assetID); err != nil {
			t.Fatal(err)
		}
		videoMedia = mediaapp.NewService(mediapg.New(db, audit), provider, 50<<20, 15*time.Minute)
		question := `{"text":"فيديو الاختبار المحلي","interactiveQuestions":[{"id":"local-question","timestamp":12,"inlineQuestion":{"text":"ما نتيجة اثنين زائد اثنين؟","options":["ثلاثة","أربعة","خمسة","ستة"],"correctOptionIndex":1},"mustPass":true,"actionOnFail":"continue"}]}`
		if err = db.QueryRow(ctx, `
			INSERT INTO lessons(path_id,subject_id,title,description,lesson_type,content_text,video_source,video_url,duration_seconds,workflow_status,is_visible,is_locked,owner_type,created_by,approved_by,approved_at)
			VALUES($1::uuid,$2::uuid,'فيديو مجاني حي','اختبار أدوات التحكم','video',$4,'upload','',30,'approved',true,false,'platform',$3::uuid,$3::uuid,now()) RETURNING id::text
		`, p.ID, subj.ID, adminUser.ID, question).Scan(&freeVideoID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO lesson_assets(lesson_id,asset_id,purpose) VALUES($1::uuid,$2::uuid,'video')`, freeVideoID, assetID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO course_lessons(module_id,lesson_id,is_preview,sort_order) VALUES($1::uuid,$2::uuid,false,2)`, freeModuleID, freeVideoID); err != nil {
			t.Fatal(err)
		}
		if err = db.QueryRow(ctx, `INSERT INTO foundation_topics(path_id,subject_id,code,title,sort_order,status,is_visible,is_locked,created_by) VALUES($1,$2,'CHECKPOINT-QA','موضوع اختبار السؤال',0,'active',true,false,$3) RETURNING id::text`, p.ID, subj.ID, adminUser.ID).Scan(&checkpointTopicID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO topic_lessons(topic_id,lesson_id,sort_order) VALUES($1,$2,0)`, checkpointTopicID, freeVideoID); err != nil {
			t.Fatal(err)
		}

	}

	validityDays := 365
	membershipProduct, err := commerceService.CreateProduct(ctx, adminUser, commerce.ProductWrite{
		Code:        "PKG-GOLDEN_EXCELLENCE-ANNUAL",
		ProductType: commerce.ProductMembership,
		Name:        "باقة التميز والمحاكيات (سنوي)",
		Description: "وصول شامل للدورات وبنك الأسئلة",
		Status:      commerce.ProductActive,
		AccessMode:  commerce.AccessPaid,
		PriceMinor:  37900,
		Currency:    "SAR",
		IsVisible:   true,
		Package: &commerce.PackageWrite{
			PackageKind:  commerce.PackageMembership,
			ValidityDays: &validityDays,
			Items:        []commerce.PackageItem{{ScopeType: commerce.ScopeAll}},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	contentService := contentapp.NewServiceWithAuthorScope(contentRepo, contentapp.NewCombinedAuthorScope(contentRepo, orgRepo), commerceService)
	if videoMedia != nil {
		contentService.WithMediaPresigner(videoMedia)
	}
	checkoutService := commerceapp.NewCheckoutService(commerceRepo, commerce.CheckoutPolicy{GatewayMode: commerce.GatewayManualReview}, contentRepo)
	accessService := commerceapp.NewAccessService(commerceRepo, commerceRepo, orgRepo)
	learningRepo := learningpg.New(db, audit)
	lessonProgressService := learningapp.NewLessonProgressService(learningRepo, contentRepo, contentService)
	commRepo := communicationpg.New(db, audit)
	commService := communicationapp.NewService(commRepo, identityRepo)
	orgService := orgapp.NewService(orgRepo)

	var trainerEmail, teacherEmail string
	if os.Getenv("COMMERCE_ADMIN_PATH_DATA") == "1" {
		seedAdminPathBrowserFixture(t, ctx, db, p.ID, subj.ID, adminUser.ID, freeLessonID)
		trainer, e := identityRepo.CreateUser(ctx, "مدرب المسار التجريبي", "trainer-"+schema+"@example.invalid", hash, identity.RoleTeacher)
		if e != nil {
			t.Fatal(e)
		}
		teacher, e := identityRepo.CreateUser(ctx, "معلم غير معين", "teacher-"+schema+"@example.invalid", hash, identity.RoleTeacher)
		if e != nil {
			t.Fatal(e)
		}
		trainerEmail, teacherEmail = trainer.Email, teacher.Email
		if _, e = db.Exec(ctx, `INSERT INTO content_trainer_subject_scopes(user_id,subject_id,created_by) VALUES($1::uuid,$2::uuid,$3::uuid)`, trainer.ID, subj.ID, adminUser.ID); e != nil {
			t.Fatal(e)
		}

	}
	assessmentRepo := assessmentpg.New(db, audit)
	placements := assessmentapp.NewPlacementServiceWithCommerce(assessmentRepo, assessmentapp.NewService(assessmentRepo), contentRepo, commerceService).WithCoursePlacementAuthority(contentService)

	router := httpserver.New("", httpserver.Dependencies{
		Logger:                slog.New(slog.NewTextHandler(io.Discard, nil)),
		DB:                    db,
		Identity:              identityhttp.New(auth, false),
		Organizations:         organizationshttp.New(orgService, auth),
		Taxonomy:              taxonomyhttp.New(taxService, auth),
		QuestionBank:          questionhttp.New(questionapp.NewService(questionpg.New(db, audit)), auth),
		Courses:               contenthttp.NewCourses(contentService, auth),
		Lessons:               contenthttp.NewLessons(contentService, auth),
		Foundation:            contenthttp.NewFoundation(contentService, auth),
		Library:               contenthttp.NewLibrary(contentService, auth),
		LearningSpaces:        contenthttp.NewLearningSpaces(contentService, auth),
		LearningProgress:      learninghttp.NewLessonProgress(lessonProgressService, auth),
		AssessmentPlacements:  assessmenthttp.NewPlacements(placements, auth),
		Assessments:           assessmenthttp.NewWithDistribution(assessmentapp.NewService(assessmentRepo), auth, nil, placements),
		NavigationPreferences: navigation.NewHandler(navigation.NewService(navigation.NewPostgres(db)), auth),
		ContentManagement:     contenthttp.NewManagementWithPresentation(contentService, auth, contentapp.NewFontService(contentRepo), contentapp.NewHomepageService(contentRepo), contentapp.NewContactWidgetService(contentRepo)),
		Notifications:         communicationhttp.New(commService, auth),
		Commerce:              commercehttp.NewWithAccess(commerceService, checkoutService, accessService, auth, nil),
	})
	server := httptest.NewServer(router.Handler)
	t.Cleanup(server.Close)

	webDir, err := filepath.Abs("../../../../apps/web")
	if err != nil {
		t.Fatal(err)
	}
	args := []string{"node_modules/@playwright/test/cli.js", "test", "tests/e2e/commerce-live.spec.ts", "--project=chromium", "--workers=1"}
	if os.Getenv("COMMERCE_ADMIN_PATH_DATA") == "1" {
		args = append(args, "--grep", "admin path inventory exact scope")
	} else if os.Getenv("COMMERCE_PUBLIC_COURSE_ONLY") == "1" {
		args = append(args, "--grep", "public course access")
	}
	cmd := exec.CommandContext(ctx, "node", args...)
	cmd.WaitDelay = 5 * time.Second
	cmd.Dir = webDir
	cmd.Env = append(
		os.Environ(),
		"CI=1",
		"COMMERCE_LIVE=1",
		"E2E_API_TARGET="+server.URL,
		"COMMERCE_ADMIN_EMAIL="+adminUser.Email,
		"COMMERCE_TRAINER_EMAIL="+trainerEmail,
		"COMMERCE_TEACHER_EMAIL="+teacherEmail,
		"COMMERCE_STUDENT1_EMAIL="+student1.Email,
		"COMMERCE_STUDENT2_EMAIL="+student2.Email,
		"COMMERCE_PASSWORD="+password,
		"COMMERCE_COURSE_ID="+courseID,
		"COMMERCE_COURSE_PRODUCT_ID="+courseProduct.ID,
		"COMMERCE_MEMBERSHIP_PRODUCT_ID="+membershipProduct.ID,
		"COMMERCE_PREVIEW_LESSON_ID="+previewLessonID,
		"COMMERCE_PAID_LESSON_ID="+paidLessonID,
		"COMMERCE_FREE_COURSE_ID="+freeCourseID,
		"COMMERCE_FREE_LESSON_ID="+freeLessonID,
		"COMMERCE_FREE_VIDEO_ID="+freeVideoID,
		"CHECKPOINT_TOPIC_ID="+checkpointTopicID,
		"CHECKPOINT_PATH_ID="+p.ID,
		"CHECKPOINT_SUBJECT_ID="+subj.ID,
	)
	output, err := cmd.CombinedOutput()
	t.Log(string(output))
	if err != nil {
		t.Fatalf("live commerce browser E2E failed: %v", err)
	}
	if os.Getenv("COMMERCE_ADMIN_PATH_DATA") == "1" {
		var copies int
		if err = db.QueryRow(ctx, `SELECT count(*) FROM audit_logs a JOIN commerce_products target ON target.id::text=a.resource_id JOIN commerce_products source ON source.id::text=a.metadata->>'copiedFromProductId'
WHERE a.action='commerce.product.create' AND source.id<>target.id AND a.metadata->>'copiedFromProductRevision'=source.revision::text
  AND NOT target.is_visible AND a.metadata->>'isVisible'='false' AND (a.metadata->>'priceMinor')::bigint=target.price_minor
  AND jsonb_array_length(a.metadata->'scopeItems')=4`).Scan(&copies); err != nil || copies != 1 {
			t.Fatalf("package copy lineage was not recorded: %d %v", copies, err)
		}
		t.Log("ACTUAL_PACKAGE_COPY_AUDIT_LINEAGE")
	}
	if videoMedia != nil && os.Getenv("COMMERCE_ADMIN_PATH_DATA") != "1" && videoReads.Load() == 0 {
		t.Fatal("browser never retrieved signed private video bytes")
	}
}
