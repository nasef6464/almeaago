package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmentpg "github.com/nasef6464/almeaago/internal/assessment/repository/postgres"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	commercepg "github.com/nasef6464/almeaago/internal/commerce/repository/postgres"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// Pause a real writer after its transactional mutation/audit, before commit.
// The opposing repository operation must demonstrably wait on a PostgreSQL lock.
type scopeAuditGate struct {
	action           string
	entered, release chan struct{}
	writer           *operationspg.AuditWriter
}

func (g *scopeAuditGate) WriteTx(ctx context.Context, tx pgx.Tx, event operations.AuditEvent) error {
	if err := g.writer.WriteTx(ctx, tx, event); err != nil {
		return err
	}
	if event.Action != g.action {
		return nil
	}
	close(g.entered)
	select {
	case <-g.release:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func scopeRace(t *testing.T, ctx context.Context, db *pgxpool.Pool, action string, first func(*scopeAuditGate) error, second func() error) (error, error) {
	t.Helper()
	gate := &scopeAuditGate{action: action, entered: make(chan struct{}), release: make(chan struct{}), writer: operationspg.NewAuditWriter()}
	var once sync.Once
	release := func() { once.Do(func() { close(gate.release) }) }
	defer release()
	firstDone, secondDone := make(chan error, 1), make(chan error, 1)
	go func() { firstDone <- first(gate) }()
	select {
	case <-gate.entered:
	case err := <-firstDone:
		t.Fatalf("first writer did not reach gate: %v", err)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	go func() { secondDone <- second() }()
	deadline := time.Now().Add(5 * time.Second)
	for {
		select {
		case err := <-secondDone:
			t.Fatalf("second writer did not wait for course/lesson lock: %v", err)
		default:
		}
		var blocked bool
		if err := db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND application_name=current_setting('application_name') AND pid<>pg_backend_pid() AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0)`).Scan(&blocked); err != nil {
			t.Fatal(err)
		}
		if blocked {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("expected real PostgreSQL row-lock wait")
		}
		time.Sleep(10 * time.Millisecond)
	}
	release()
	select {
	case err := <-firstDone:
		select {
		case secondErr := <-secondDone:
			return err, secondErr
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	return nil, nil
}

func TestCourseScopeIntegrityTransactionsPostgres(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("requires dedicated migrated test PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "localhost" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback PostgreSQL required")
	}
	cfg.MaxConns = 8
	cfg.ConnConfig.RuntimeParams["application_name"] = fmt.Sprint("course-scope-test-", time.Now().UnixNano())
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	suffix := fmt.Sprint(time.Now().UnixNano())
	insertID := func(query string, args ...any) string {
		t.Helper()
		var id string
		if err := db.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	actor := insertID(`INSERT INTO users(email,name,password_hash) VALUES($1,'scope audit','synthetic-only') RETURNING id::text`, "course-scope-"+suffix+"@example.invalid")
	path1 := insertID(`INSERT INTO paths(code,name) VALUES($1,'old path') RETURNING id::text`, "scope-old-"+suffix)
	path2 := insertID(`INSERT INTO paths(code,name) VALUES($1,'new path') RETURNING id::text`, "scope-new-"+suffix)
	sub1 := insertID(`INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'scope','old subject') RETURNING id::text`, path1)
	sub2 := insertID(`INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'scope','new subject') RETURNING id::text`, path2)
	skill1 := insertID(`INSERT INTO skills(subject_id,code,name,kind) VALUES($1::uuid,'scope','old skill','main') RETURNING id::text`, sub1)
	skill2 := insertID(`INSERT INTO skills(subject_id,code,name,kind) VALUES($1::uuid,'scope','new skill','main') RETURNING id::text`, sub2)
	audit := operationspg.NewAuditWriter()
	contentRepo := contentpg.New(db, audit)
	commerceRepo := commercepg.New(db, audit)
	assessmentRepo := assessmentpg.New(db, audit)
	courseWrite := func(targetNew bool) content.CourseWrite {
		p, s, k := path1, sub1, skill1
		if targetNew {
			p, s, k = path2, sub2, skill2
		}
		return content.CourseWrite{PathID: p, SubjectID: s, Title: "scope course", Level: content.CourseBeginner, OwnerType: content.OwnerPlatform, IsVisible: true, Presentation: json.RawMessage(`{}`), SkillIDs: []string{k}}
	}
	lessonWrite := func(targetNew bool) content.LessonWrite {
		p, s, k := path1, sub1, skill1
		if targetNew {
			p, s, k = path2, sub2, skill2
		}
		return content.LessonWrite{PathID: p, SubjectID: s, Title: "scope lesson", LessonType: content.LessonText, ContentText: "test text", OwnerType: content.OwnerPlatform, IsVisible: true, SkillIDs: []string{k}}
	}
	newCourse := func(t *testing.T, legacyPublished bool) content.Course {
		t.Helper()
		row, err := contentRepo.CreateCourse(ctx, actor, courseWrite(false))
		if err != nil {
			t.Fatal(err)
		}
		if legacyPublished {
			if _, err = db.Exec(ctx, `UPDATE courses SET workflow_status='approved',is_published=true WHERE id=$1::uuid`, row.ID); err != nil {
				t.Fatal(err)
			}
		}
		return row
	}
	newLesson := func(t *testing.T) content.Lesson {
		t.Helper()
		row, err := contentRepo.CreateLesson(ctx, actor, lessonWrite(false))
		if err != nil {
			t.Fatal(err)
		}
		return row
	}
	assertScope := func(t *testing.T, id, p, s, k string) {
		t.Helper()
		row, err := contentRepo.GetCourse(ctx, id)
		if err != nil || row.PathID != p || row.SubjectID != s || len(row.SkillIDs) != 1 || row.SkillIDs[0] != k {
			t.Fatalf("scope/skills changed unexpectedly: %+v %v", row, err)
		}
	}
	zero, one := 0, 1
	offerWrite := func() commerce.CourseOfferWrite {
		return commerce.CourseOfferWrite{Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", IsVisible: true, ExpectedOfferRevision: &zero, ExpectedCourseRevision: &one}
	}
	assertErrors := func(t *testing.T, first, second, want error) {
		t.Helper()
		if first != nil || !errors.Is(second, want) {
			t.Fatalf("first=%v second=%v want %v", first, second, want)
		}
	}

	t.Run("offer first prevents retarget and preserves existing entitlement", func(t *testing.T) {
		c := newCourse(t, false)
		var product commerce.Product
		first, second := scopeRace(t, ctx, db, "commerce.course_offer.create", func(g *scopeAuditGate) error {
			var err error
			product, err = commercepg.New(db, g).UpsertCourseOffer(ctx, actor, c.ID, offerWrite())
			return err
		}, func() error { _, err := contentRepo.UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true)); return err })
		assertErrors(t, first, second, content.ErrScopeLocked)
		assertScope(t, c.ID, path1, sub1, skill1)
		now := time.Now().Add(-time.Minute)
		grant, err := commerceRepo.GrantEntitlement(ctx, actor, commerce.EntitlementGrant{SubjectType: commerce.SubjectUser, UserID: actor, ProductID: product.ID, StartsAt: &now, IdempotencyKey: "scope-grant-" + suffix})
		if err != nil {
			t.Fatal(err)
		}
		if _, err = contentRepo.UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true)); !errors.Is(err, content.ErrScopeLocked) {
			t.Fatalf("linked course moved: %v", err)
		}
		w := courseWrite(false)
		w.Title = "renamed same scope"
		if _, err = contentRepo.UpdateCourse(ctx, actor, c.ID, 1, w); err != nil {
			t.Fatalf("same-scope metadata rejected: %v", err)
		}
		stored, err := commerceRepo.GetProduct(ctx, product.ID)
		if err != nil || stored.PriceMinor != 5000 || stored.Revision != 1 {
			t.Fatalf("offer changed: %+v %v", stored, err)
		}
		var status, productID string
		if err = db.QueryRow(ctx, `SELECT status,product_id::text FROM commerce_entitlements WHERE id=$1::uuid`, grant.ID).Scan(&status, &productID); err != nil || status != "active" || productID != product.ID {
			t.Fatalf("existing entitlement changed: %s %s %v", status, productID, err)
		}
	})
	t.Run("move first invalidates stale canonical offer revision", func(t *testing.T) {
		c := newCourse(t, false)
		first, second := scopeRace(t, ctx, db, "content.course.update", func(g *scopeAuditGate) error {
			_, err := contentpg.New(db, g).UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true))
			return err
		}, func() error { _, err := commerceRepo.UpsertCourseOffer(ctx, actor, c.ID, offerWrite()); return err })
		assertErrors(t, first, second, commerce.ErrVersionConflict)
		assertScope(t, c.ID, path2, sub2, skill2)
		var count int
		if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_products WHERE course_id=$1::uuid`, c.ID).Scan(&count); err != nil || count != 0 {
			t.Fatalf("stale offer persisted %d %v", count, err)
		}
	})
	t.Run("module creation first protects populated draft", func(t *testing.T) {
		c := newCourse(t, false)
		first, second := scopeRace(t, ctx, db, "content.course.module.create", func(g *scopeAuditGate) error {
			_, _, err := contentpg.New(db, g).CreateCourseModule(ctx, actor, c.ID, 1, "section", "", 1)
			return err
		}, func() error { _, err := contentRepo.UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true)); return err })
		assertErrors(t, first, second, content.ErrVersionConflict)
		if _, err := contentRepo.UpdateCourse(ctx, actor, c.ID, 2, courseWrite(true)); !errors.Is(err, content.ErrScopeLocked) {
			t.Fatalf("populated move accepted: %v", err)
		}
		assertScope(t, c.ID, path1, sub1, skill1)
	})
	t.Run("scope move first rejects stale module composition", func(t *testing.T) {
		c := newCourse(t, false)
		first, second := scopeRace(t, ctx, db, "content.course.update", func(g *scopeAuditGate) error {
			_, err := contentpg.New(db, g).UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true))
			return err
		}, func() error {
			_, _, err := contentRepo.CreateCourseModule(ctx, actor, c.ID, 1, "old section", "", 1)
			return err
		})
		assertErrors(t, first, second, content.ErrVersionConflict)
		assertScope(t, c.ID, path2, sub2, skill2)
	})
	t.Run("lesson placement first prevents independent scope edit", func(t *testing.T) {
		c, l := newCourse(t, false), newLesson(t)
		m, rev, err := contentRepo.CreateCourseModule(ctx, actor, c.ID, 1, "section", "", 1)
		if err != nil {
			t.Fatal(err)
		}
		first, second := scopeRace(t, ctx, db, "content.course.lesson.place", func(g *scopeAuditGate) error {
			_, err := contentpg.New(db, g).PlaceCourseLesson(ctx, actor, c.ID, m.ID, l.ID, rev, 1, false)
			return err
		}, func() error { _, err := contentRepo.UpdateLesson(ctx, actor, l.ID, 1, lessonWrite(true)); return err })
		assertErrors(t, first, second, content.ErrScopeLocked)
		row, err := contentRepo.GetLesson(ctx, l.ID)
		if err != nil || row.SubjectID != sub1 {
			t.Fatalf("lesson scope changed: %+v %v", row, err)
		}
	})
	t.Run("lesson move first prevents stale cross-scope placement", func(t *testing.T) {
		c, l := newCourse(t, false), newLesson(t)
		m, rev, err := contentRepo.CreateCourseModule(ctx, actor, c.ID, 1, "section", "", 1)
		if err != nil {
			t.Fatal(err)
		}
		first, second := scopeRace(t, ctx, db, "content.lesson.update", func(g *scopeAuditGate) error {
			_, err := contentpg.New(db, g).UpdateLesson(ctx, actor, l.ID, 1, lessonWrite(true))
			return err
		}, func() error {
			_, err := contentRepo.PlaceCourseLesson(ctx, actor, c.ID, m.ID, l.ID, rev, 1, false)
			return err
		})
		assertErrors(t, first, second, content.ErrConflict)
		row, err := contentRepo.GetCourse(ctx, c.ID)
		if err != nil || row.Revision != rev {
			t.Fatalf("failed placement revision did not roll back: %+v %v", row, err)
		}
	})

	// Use a published assessment version in the old scope. Create as a fixture
	// inside one transaction to satisfy deferred version foreign keys.
	assessmentID := func() string {
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		var id string
		if err = tx.QueryRow(ctx, `INSERT INTO assessments(assessment_code) VALUES($1) RETURNING id::text`, "scope-assessment-"+suffix).Scan(&id); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at) VALUES($1::uuid,1,'scope assessment',$2::uuid,$3::uuid,'normal','exam','published',now())`, id, path1, sub1); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `UPDATE assessments SET workflow_status='approved',published_version=1,is_published=true WHERE id=$1::uuid`, id); err != nil {
			t.Fatal(err)
		}
		if err = tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
		return id
	}()
	placement := func(c string) assessment.PlacementWrite {
		return assessment.PlacementWrite{CourseGuard: &assessment.CoursePlacementGuard{CourseID: c, AssessmentID: assessmentID, CourseRevision: 1, AssessmentRevision: 1}, Slot: assessment.PlacementCourse, ExpectedPublishedVersion: 1, PathID: path1, SubjectID: sub1, CourseID: c, AccessType: assessment.PlacementAccessInherit, IsVisible: true}
	}
	reopen := func(t *testing.T, c string) error {
		_, err := contentRepo.SetCourseWorkflow(ctx, actor, c, 1, content.WorkflowDraft, "")
		return err
	}
	t.Run("assessment placement first prevents subsequent retarget even after reopen", func(t *testing.T) {
		c := newCourse(t, true)
		first, second := scopeRace(t, ctx, db, "assessment.placement.create", func(g *scopeAuditGate) error {
			_, err := assessmentpg.New(db, g).CreatePlacement(ctx, actor, assessmentID, placement(c.ID))
			return err
		}, func() error { return reopen(t, c.ID) })
		if first != nil || second != nil {
			t.Fatalf("placement/reopen errors: %v %v", first, second)
		}
		if _, err := contentRepo.UpdateCourse(ctx, actor, c.ID, 2, courseWrite(true)); !errors.Is(err, content.ErrScopeLocked) {
			t.Fatalf("assessment-linked course moved: %v", err)
		}
		assertScope(t, c.ID, path1, sub1, skill1)
	})
	t.Run("scope move first rejects stale assessment placement", func(t *testing.T) {
		c := newCourse(t, false)
		first, second := scopeRace(t, ctx, db, "content.course.update", func(g *scopeAuditGate) error {
			_, err := contentpg.New(db, g).UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true))
			return err
		}, func() error {
			_, err := assessmentRepo.CreatePlacement(ctx, actor, assessmentID, placement(c.ID))
			return err
		})
		assertErrors(t, first, second, assessment.ErrConflict)
	})
	for _, kind := range []commerce.ProductType{commerce.ProductCourse, commerce.ProductPackage} {
		t.Run(string(kind)+" direct target races", func(t *testing.T) {
			makeWrite := func(c string, seq string) commerce.ProductWrite {
				w := commerce.ProductWrite{Code: "scope-" + string(kind) + "-" + suffix + seq, Name: "scope product", ProductType: kind, Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", IsVisible: true}
				if kind == commerce.ProductCourse {
					w.CourseID = c
				} else {
					w.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeCourse, CourseID: c}}}
				}
				return w
			}
			c := newCourse(t, true)
			first, second := scopeRace(t, ctx, db, "commerce.product.create", func(g *scopeAuditGate) error {
				_, err := commercepg.New(db, g).CreateProduct(ctx, actor, makeWrite(c.ID, "A"))
				return err
			}, func() error { return reopen(t, c.ID) })
			if first != nil || second != nil {
				t.Fatalf("target/reopen errors %v %v", first, second)
			}
			if _, err := contentRepo.UpdateCourse(ctx, actor, c.ID, 2, courseWrite(true)); !errors.Is(err, content.ErrScopeLocked) {
				t.Fatalf("commerce-linked course moved: %v", err)
			}
			assertScope(t, c.ID, path1, sub1, skill1)
			c = newCourse(t, false)
			first, second = scopeRace(t, ctx, db, "content.course.update", func(g *scopeAuditGate) error {
				_, err := contentpg.New(db, g).UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true))
				return err
			}, func() error { _, err := commerceRepo.CreateProduct(ctx, actor, makeWrite(c.ID, "B")); return err })
			assertErrors(t, first, second, commerce.ErrConflict)
			assertScope(t, c.ID, path2, sub2, skill2)
		})
	}
	t.Run("package update adds course target under the same lock order", func(t *testing.T) {
		makePackage := func(code string) commerce.ProductWrite {
			return commerce.ProductWrite{Code: code, Name: "scope package", ProductType: commerce.ProductPackage, Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", IsVisible: true, Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeSubject, SubjectID: sub1, ContentType: commerce.ContentTests}}}}
		}
		initial := makePackage("scope-update-first-" + suffix)
		product, err := commerceRepo.CreateProduct(ctx, actor, initial)
		if err != nil {
			t.Fatal(err)
		}
		c := newCourse(t, true)
		initial.Package.Items = []commerce.PackageItem{{ScopeType: commerce.ScopeCourse, CourseID: c.ID}}
		first, second := scopeRace(t, ctx, db, "commerce.product.update", func(g *scopeAuditGate) error {
			_, err := commercepg.New(db, g).UpdateProduct(ctx, actor, product.ID, product.Revision, initial)
			return err
		}, func() error { return reopen(t, c.ID) })
		if first != nil || second != nil {
			t.Fatalf("package update/reopen %v %v", first, second)
		}
		if _, err = contentRepo.UpdateCourse(ctx, actor, c.ID, 2, courseWrite(true)); !errors.Is(err, content.ErrScopeLocked) {
			t.Fatalf("package item target moved: %v", err)
		}
		initial = makePackage("scope-update-second-" + suffix)
		product, err = commerceRepo.CreateProduct(ctx, actor, initial)
		if err != nil {
			t.Fatal(err)
		}
		c = newCourse(t, false)
		initial.Package.Items = []commerce.PackageItem{{ScopeType: commerce.ScopeCourse, CourseID: c.ID}}
		first, second = scopeRace(t, ctx, db, "content.course.update", func(g *scopeAuditGate) error {
			_, err := contentpg.New(db, g).UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true))
			return err
		}, func() error {
			_, err := commerceRepo.UpdateProduct(ctx, actor, product.ID, product.Revision, initial)
			return err
		})
		assertErrors(t, first, second, commerce.ErrConflict)
		stored, err := commerceRepo.GetProduct(ctx, product.ID)
		if err != nil || stored.Revision != product.Revision || stored.Package == nil || len(stored.Package.Items) != 1 || stored.Package.Items[0].SubjectID != sub1 {
			t.Fatalf("stale package edit changed prior items: %+v %v", stored, err)
		}
	})
	t.Run("legacy approval history locks empty reopened course", func(t *testing.T) {
		c := newCourse(t, false)
		if _, err := db.Exec(ctx, `INSERT INTO audit_logs(resource_type,resource_id,action,metadata) VALUES('course',$1,'content.course.publication','{"isPublished":true}'::jsonb)`, c.ID); err != nil {
			t.Fatal(err)
		}
		if _, err := contentRepo.UpdateCourse(ctx, actor, c.ID, 1, courseWrite(true)); !errors.Is(err, content.ErrScopeLocked) {
			t.Fatalf("prior publication not preserved: %v", err)
		}
		if _, err := contentRepo.UpdateCourse(ctx, actor, strings.ToUpper(c.ID), 1, courseWrite(true)); !errors.Is(err, content.ErrScopeLocked) {
			t.Fatalf("uppercase UUID bypassed publication history: %v", err)
		}
		assertScope(t, c.ID, path1, sub1, skill1)
	})
	t.Run("multi-course package order is deterministic", func(t *testing.T) {
		a, b := newCourse(t, true), newCourse(t, true)
		write := func(code string, ids ...string) commerce.ProductWrite {
			w := commerce.ProductWrite{Code: code, Name: "scope multi package", ProductType: commerce.ProductPackage, Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 1000, Currency: "SAR", IsVisible: true, Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle}}
			for _, id := range ids {
				w.Package.Items = append(w.Package.Items, commerce.PackageItem{ScopeType: commerce.ScopeCourse, CourseID: id})
			}
			return w
		}
		first, second := scopeRace(t, ctx, db, "commerce.product.create", func(g *scopeAuditGate) error {
			_, err := commercepg.New(db, g).CreateProduct(ctx, actor, write("scope-multi-a-"+suffix, a.ID, b.ID))
			return err
		}, func() error {
			_, err := commerceRepo.CreateProduct(ctx, actor, write("scope-multi-b-"+suffix, b.ID, a.ID))
			return err
		})
		if first != nil || second != nil {
			t.Fatalf("reversed multi-course item order caused conflict: %v %v", first, second)
		}
	})
}
