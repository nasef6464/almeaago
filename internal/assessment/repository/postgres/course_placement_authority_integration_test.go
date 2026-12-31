package postgres

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// Fixture auth isolates the real HTTP placement handler from session login
// mechanics; the separate prepared browser harness exercises actual login.
type placementAuthorityHTTPAuth struct{ user identity.User }

func (a placementAuthorityHTTPAuth) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{User: a.user}, nil
}
func (a placementAuthorityHTTPAuth) VerifyCSRF(identityapp.Authenticated, string) error { return nil }

func TestCoursePlacementAuthorityPostgres(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("requires migrated isolated PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "localhost" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback database required")
	}
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	suffix := fmt.Sprint(time.Now().UnixNano())
	insert := func(q string, args ...any) string {
		t.Helper()
		var id string
		if err := db.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	newUser := func(name string, role identity.Role) identity.User {
		id := insert("INSERT INTO users(email,name,password_hash) VALUES($1,$2,'synthetic-only') RETURNING id::text", name+"-"+suffix+"@example.invalid", name)
		exec("INSERT INTO user_roles(user_id,role) VALUES($1::uuid,$2)", id, string(role))
		return identity.User{ID: id, Roles: []identity.Role{role}}
	}
	admin := newUser("placement-admin", identity.RoleAdmin)
	owner := newUser("placement-owner", identity.RoleTeacher)
	assigned := newUser("placement-assigned", identity.RoleTeacher)
	other := newUser("placement-other", identity.RoleTeacher)
	student := newUser("placement-student", identity.RoleStudent)
	path := insert("INSERT INTO paths(code,name) VALUES($1,'authority path') RETURNING id::text", "authority-"+suffix)
	sub := insert("INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'authority','authority subject') RETURNING id::text", path)
	school := insert("INSERT INTO schools(code,name) VALUES($1,'authority school') RETURNING id::text", "authority-school-"+suffix)
	for _, actor := range []identity.User{owner, assigned, other} {
		exec("INSERT INTO content_trainer_subject_scopes(user_id,subject_id) VALUES($1::uuid,$2::uuid)", actor.ID, sub)
		exec("INSERT INTO content_trainer_permissions(user_id,permissions) VALUES($1::uuid,'{\"manageAssessments\":true,\"canDelete\":true}')", actor.ID)
	}
	course := insert("INSERT INTO courses(path_id,subject_id,title,workflow_status,is_published,owner_type,owner_user_id,assigned_teacher_id) VALUES($1::uuid,$2::uuid,'authority course','approved',true,'teacher',$3::uuid,$4::uuid) RETURNING id::text", path, sub, owner.ID, assigned.ID)
	newAssessment := func(name, kind, ownerID, schoolID, draftID string) string {
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		var id string
		err = tx.QueryRow(ctx, "INSERT INTO assessments(assessment_code,owner_type,owner_user_id,owner_school_id,school_draft_school_id) VALUES($1,$2,NULLIF($3,'')::uuid,NULLIF($4,'')::uuid,NULLIF($5,'')::uuid) RETURNING id::text", name+"-"+suffix, kind, ownerID, schoolID, draftID).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		_, err = tx.Exec(ctx, "INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at) VALUES($1::uuid,1,$2,$3::uuid,$4::uuid,'normal','practice','published',now())", id, name, path, sub)
		if err != nil {
			t.Fatal(err)
		}
		_, err = tx.Exec(ctx, "UPDATE assessments SET workflow_status='approved',published_version=1,is_published=true WHERE id=$1::uuid", id)
		if err != nil {
			t.Fatal(err)
		}
		if err = tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
		return id
	}
	owned := newAssessment("owner", "teacher", owner.ID, "", "")
	allocated := newAssessment("assigned", "teacher", assigned.ID, "", "")
	unrelated := newAssessment("unrelated", "teacher", other.ID, "", "")
	schoolOwned := newAssessment("school", "school", "", school, "")
	schoolDraft := newAssessment("school-draft", "teacher", owner.ID, "", school)
	repo := New(db, operationspg.NewAuditWriter())
	contentRepo := contentpg.New(db, nil)
	service := assessmentapp.NewPlacementService(repo, assessmentapp.NewService(repo), contentRepo).WithCoursePlacementAuthority(contentapp.NewService(contentRepo))
	write := assessment.PlacementWrite{Slot: assessment.PlacementCourse, ExpectedPublishedVersion: 1, PathID: path, SubjectID: sub, CourseID: course, AccessType: assessment.PlacementAccessInherit, IsVisible: true}
	create := func(actor identity.User, id string) assessment.Placement {
		t.Helper()
		p, err := service.Create(ctx, actor, id, write)
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	deny := func(err error) {
		t.Helper()
		if !errors.Is(err, assessmentapp.ErrForbidden) && !errors.Is(err, assessment.ErrCoursePlacementSchoolScope) {
			t.Fatalf("expected forbidden, got %v", err)
		}
	}
	// Assessment permission alone cannot change a course, even for its owner.
	_, err = service.Create(ctx, owner, owned, write)
	if !errors.Is(err, assessmentapp.ErrForbidden) {
		t.Fatalf("expected owner without course permission to be denied, got %v", err)
	}
	// Give all three the same grant so the unrelated denial below still
	// exercises course ownership/assignment rather than a missing permission.
	for _, actor := range []identity.User{owner, assigned, other} {
		exec(`UPDATE content_trainer_permissions SET permissions=permissions || '{"manageCourses":true}'::jsonb WHERE user_id=$1::uuid`, actor.ID)
	}
	_, err = service.Create(ctx, other, unrelated, write)
	deny(err)
	p := create(owner, owned)
	q := create(assigned, allocated)
	alien := create(admin, unrelated)
	patch := func(p assessment.Placement, visible bool) assessment.PlacementPatch {
		return assessment.PlacementPatch{ExpectedUpdatedAt: p.UpdatedAt, IsVisible: visible, SortOrder: 8}
	}
	_, err = service.Patch(ctx, other, alien.ID, patch(alien, true))
	deny(err)
	_, err = service.Patch(ctx, other, alien.ID, patch(alien, false))
	deny(err)
	deny(service.DeletePlacement(ctx, other, alien.ID))
	deny(service.DeletePlacement(ctx, owner, alien.ID))
	p, err = service.Patch(ctx, owner, p.ID, patch(p, true))
	if err != nil || p.SortOrder != 8 {
		t.Fatalf("owner reorder: %+v %v", p, err)
	}
	if err = service.DeletePlacement(ctx, assigned, q.ID); err != nil {
		t.Fatalf("assigned delete: %v", err)
	}
	exec("DELETE FROM content_trainer_subject_scopes WHERE user_id=$1::uuid", owner.ID)
	_, err = service.Patch(ctx, owner, p.ID, patch(p, true))
	deny(err)
	deny(service.DeletePlacement(ctx, owner, p.ID))
	_, err = service.Create(ctx, admin, schoolOwned, write)
	deny(err)
	_, err = service.Create(ctx, admin, schoolDraft, write)
	deny(err)
	// Roll forward/remediate an already-existing unsafe placement only as authorized admin.
	old := insert("INSERT INTO assessment_learning_placements(assessment_id,assessment_version,slot,access_type,path_id,subject_id,course_id,is_visible) VALUES($1::uuid,1,'course','free',$2::uuid,$3::uuid,$4::uuid,true) RETURNING id::text", schoolOwned, path, sub, course)
	oldDraft := insert("INSERT INTO assessment_learning_placements(assessment_id,assessment_version,slot,access_type,path_id,subject_id,course_id,is_visible) VALUES($1::uuid,1,'course','free',$2::uuid,$3::uuid,$4::uuid,true) RETURNING id::text", schoolDraft, path, sub, course)
	// Legacy rows stay intact for staff remediation, but must never appear to
	// a student or a guest or grant a fresh attempt, even with a free override.
	learnerQuery := assessment.LearnerPlacementQuery{Slot: assessment.PlacementCourse, PathID: path, SubjectID: sub, CourseID: course, Page: 1, Limit: 20}
	for _, actor := range []identity.User{student, {}} {
		cards, readErr := service.Learner(ctx, actor, learnerQuery)
		if readErr != nil || len(cards.Items) != 2 {
			t.Fatalf("expected only two legitimate course cards: %+v %v", cards, readErr)
		}
		for _, card := range cards.Items {
			if card.PlacementID != p.ID && card.PlacementID != alien.ID {
				t.Fatalf("legacy course school placement leaked: %+v", card)
			}
		}
	}
	for _, id := range []string{old, oldDraft} {
		if _, startErr := service.Start(ctx, student, id, "legacy-school-start-"+id); !errors.Is(startErr, assessment.ErrNotFound) {
			t.Fatalf("legacy school new start: %v", startErr)
		}
		if _, startErr := repo.StartPlacement(ctx, student.ID, id, "direct-legacy-school-start-"+id); !errors.Is(startErr, assessment.ErrNotFound) {
			t.Fatalf("legacy school transactional start: %v", startErr)
		}
	}
	handler := assessmenthttp.NewPlacements(service, placementAuthorityHTTPAuth{user: student})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/available?slot=course&pathId="+path+"&subjectId="+sub+"&courseId="+course, nil))
	if response.Code != http.StatusOK || strings.Contains(response.Body.String(), old) || strings.Contains(response.Body.String(), oldDraft) || !strings.Contains(response.Body.String(), p.ID) {
		t.Fatalf("legacy school card HTTP response %d: %s", response.Code, response.Body.String())
	}
	for _, id := range []string{old, oldDraft} {
		response = httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/"+id+"/start", strings.NewReader(`{"startKey":"http-legacy-school-"}`))
		req.Header.Set("Content-Type", "application/json")
		handler.ServeHTTP(response, req)
		if response.Code != http.StatusNotFound {
			t.Fatalf("legacy school new start HTTP response %d: %s", response.Code, response.Body.String())
		}
	}
	resources, err := repo.ListStudyPlanResources(ctx, student.ID, path, []string{sub}, []string{course}, 20)
	if err != nil || len(resources) != 2 {
		t.Fatalf("legacy course school study plan exposure: %+v %v", resources, err)
	}
	// Existing non-course behavior is deliberately unchanged.
	training := insert("INSERT INTO assessment_learning_placements(assessment_id,assessment_version,slot,access_type,path_id,subject_id,is_visible) VALUES($1::uuid,1,'training','free',$2::uuid,$3::uuid,true) RETURNING id::text", schoolOwned, path, sub)
	learnerQuery.Slot, learnerQuery.CourseID = assessment.PlacementTraining, ""
	cards, err := service.Learner(ctx, student, learnerQuery)
	if err != nil || len(cards.Items) != 1 || cards.Items[0].PlacementID != training {
		t.Fatalf("changed non-course school behavior: %+v %v", cards, err)
	}
	legacy, err := repo.GetPlacement(ctx, old)
	if err != nil {
		t.Fatal(err)
	}
	legacy, err = service.Patch(ctx, admin, legacy.ID, patch(legacy, false))
	if err != nil || legacy.IsVisible {
		t.Fatalf("legacy hide: %+v %v", legacy, err)
	}
	_, err = service.Patch(ctx, admin, legacy.ID, patch(legacy, true))
	deny(err)
	if err = service.DeletePlacement(ctx, admin, legacy.ID); err != nil {
		t.Fatalf("legacy cleanup delete: %v", err)
	}
	// Simulate stale server authorization after independent owner/course mutation.
	write.CourseGuard = &assessment.CoursePlacementGuard{CourseID: course, AssessmentID: owned, CourseRevision: 1, AssessmentRevision: 1}
	exec("UPDATE courses SET revision=revision+1 WHERE id=$1::uuid", course)
	_, err = repo.CreatePlacement(ctx, admin.ID, owned, write)
	if !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("stale create: %v", err)
	}
	_, err = repo.PatchPlacement(ctx, admin.ID, p.ID, p.UpdatedAt, p.AccessType, true, 9, write.CourseGuard)
	if !errors.Is(err, assessment.ErrVersionConflict) {
		t.Fatalf("stale patch: %v", err)
	}
	if err = repo.DeletePlacement(ctx, admin.ID, p.ID, write.CourseGuard); !errors.Is(err, assessment.ErrVersionConflict) {
		t.Fatalf("stale delete: %v", err)
	}
	if err = service.DeletePlacement(ctx, admin, p.ID); err != nil {
		t.Fatalf("admin cleanup after revision: %v", err)
	}
}
