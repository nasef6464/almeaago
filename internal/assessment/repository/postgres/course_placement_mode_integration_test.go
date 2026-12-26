package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestCoursePlacementPinnedPracticeAndExamPostgres(t *testing.T) {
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
	insert := func(sql string, args ...any) string {
		t.Helper()
		var id string
		if err := db.QueryRow(ctx, sql, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	actor := insert(`INSERT INTO users(email,name,password_hash) VALUES($1,'course mode QA','synthetic-only') RETURNING id::text`, "course-mode-"+suffix+"@example.invalid")
	path := insert(`INSERT INTO paths(code,name) VALUES($1,'mode path') RETURNING id::text`, "mode-path-"+suffix)
	sub := insert(`INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'mode','mode subject') RETURNING id::text`, path)
	course := insert(`INSERT INTO courses(path_id,subject_id,title,workflow_status,is_published) VALUES($1::uuid,$2::uuid,'mode course','approved',true) RETURNING id::text`, path, sub)
	module := insert(`INSERT INTO course_modules(course_id,title) VALUES($1::uuid,'mode module') RETURNING id::text`, course)
	lesson := insert(`INSERT INTO lessons(path_id,subject_id,title,lesson_type,content_text,workflow_status) VALUES($1::uuid,$2::uuid,'mode lesson','text','content','approved') RETURNING id::text`, path, sub)
	if _, err = db.Exec(ctx, `INSERT INTO course_lessons(module_id,lesson_id) VALUES($1::uuid,$2::uuid)`, module, lesson); err != nil {
		t.Fatal(err)
	}
	repo := New(db, operationspg.NewAuditWriter())
	ids := map[string]assessment.NormalMode{}
	assessmentIDs := map[string]string{}
	for _, mode := range []string{"practice", "exam"} {
		var id string
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if err = tx.QueryRow(ctx, `INSERT INTO assessments(assessment_code) VALUES($1) RETURNING id::text`, "mode-"+mode+"-"+suffix).Scan(&id); err != nil {
			tx.Rollback(ctx)
			t.Fatal(err)
		}
		other := "practice"
		if mode == "practice" {
			other = "exam"
		}
		if _, err = tx.Exec(ctx, `INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at) VALUES($1::uuid,1,$2,$3::uuid,$4::uuid,'normal',$5,'published',now()),($1::uuid,2,$2,$3::uuid,$4::uuid,'normal',$6,'draft',NULL)`, id, mode, path, sub, mode, other); err != nil {
			tx.Rollback(ctx)
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `UPDATE assessments SET workflow_status='approved',published_version=1,current_version=2,is_published=true WHERE id=$1::uuid`, id); err != nil {
			tx.Rollback(ctx)
			t.Fatal(err)
		}
		if err = tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
		w := assessment.PlacementWrite{CourseGuard: &assessment.CoursePlacementGuard{CourseID: course, AssessmentID: id, CourseRevision: 1, AssessmentRevision: 1}, Slot: assessment.PlacementCourse, ExpectedPublishedVersion: 1, PathID: path, SubjectID: sub, CourseID: course, LessonID: lesson, AccessType: assessment.PlacementAccessInherit, IsVisible: true}
		placement, err := repo.CreatePlacement(ctx, actor, id, w)
		if err != nil || placement.AssessmentVersion != 1 {
			t.Fatalf("create pinned %s: %+v %v", mode, placement, err)
		}
		if _, err = repo.CreatePlacement(ctx, actor, id, w); !errors.Is(err, assessment.ErrConflict) {
			t.Fatalf("duplicate placement accepted: %v", err)
		}
		ids[placement.ID] = assessment.NormalMode(mode)
		assessmentIDs[mode] = id
	}
	result, err := repo.ListLearnerPlacements(ctx, actor, assessment.LearnerPlacementQuery{Page: 1, Limit: 10, Slot: assessment.PlacementCourse, PathID: path, SubjectID: sub, CourseID: course, LessonID: lesson})
	if err != nil || len(result.Items) != 2 {
		t.Fatalf("lesson rows: %+v %v", result, err)
	}
	for _, row := range result.Items {
		if row.NormalMode != ids[row.PlacementID] || row.AssessmentVersion != 1 || row.LessonID != lesson {
			t.Fatalf("incorrect pinned normal mode: %+v", row)
		}
	}
	// Once the next version is published, the original placement remains
	// history but is no longer a learner-visible or duplicate-blocking row.
	id := assessmentIDs["practice"]
	if _, err = db.Exec(ctx, `UPDATE assessment_versions SET version_status='published',published_at=now() WHERE assessment_id=$1::uuid AND version=2`, id); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE assessments SET published_version=2 WHERE id=$1::uuid`, id); err != nil {
		t.Fatal(err)
	}
	q := assessment.LearnerPlacementQuery{Page: 1, Limit: 10, Slot: assessment.PlacementCourse, PathID: path, SubjectID: sub, CourseID: course, LessonID: lesson}
	afterPublish, err := repo.ListLearnerPlacements(ctx, actor, q)
	if err != nil || len(afterPublish.Items) != 1 || afterPublish.Items[0].AssessmentID == id {
		t.Fatalf("historical practice v1 still visible: %+v %v", afterPublish, err)
	}
	w := assessment.PlacementWrite{CourseGuard: &assessment.CoursePlacementGuard{CourseID: course, AssessmentID: id, CourseRevision: 1, AssessmentRevision: 1}, Slot: assessment.PlacementCourse, ExpectedPublishedVersion: 1, PathID: path, SubjectID: sub, CourseID: course, LessonID: lesson, AccessType: assessment.PlacementAccessInherit, IsVisible: true}
	// The editor saw v1; a concurrent publication must not silently pin v2.
	if err := json.Unmarshal([]byte(`{"expectedPublishedVersion":1}`), &w); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.CreatePlacement(ctx, actor, id, w); !errors.Is(err, assessment.ErrVersionConflict) {
		t.Fatalf("stale editor placement was not rejected: %v", err)
	}
	retained, err := repo.ListPlacements(ctx, id, 1, 100)
	if err != nil || len(retained.Items) != 1 {
		t.Fatalf("stale write changed placements: %+v %v", retained, err)
	}
	old := retained.Items[0]
	if _, err = repo.PatchPlacement(ctx, actor, old.ID, old.UpdatedAt, assessment.PlacementAccessFree, true, 7, w.CourseGuard); !errors.Is(err, assessment.ErrVersionConflict) {
		t.Fatalf("historical active write not rejected: %v", err)
	}
	unchanged, err := repo.GetPlacement(ctx, old.ID)
	if err != nil || unchanged.SortOrder != old.SortOrder || unchanged.AccessType != old.AccessType {
		t.Fatalf("historical placement changed: %+v %v", unchanged, err)
	}
	if err := json.Unmarshal([]byte(`{"expectedPublishedVersion":2}`), &w); err != nil {
		t.Fatal(err)
	}
	// Real application + strict HTTP decoding: omitted/stale version conflict,
	// while explicit current v2 commits once.
	contentRepo := contentpg.New(db, operationspg.NewAuditWriter())
	definitions := assessmentapp.NewService(repo)
	placementService := assessmentapp.NewPlacementService(repo, definitions, contentRepo).WithCoursePlacementAuthority(contentapp.NewService(contentRepo))
	handler := assessmenthttp.NewWithDistribution(definitions, placementAuthorityHTTPAuth{user: identity.User{ID: actor, Roles: []identity.Role{identity.RoleAdmin}}}, nil, placementService)
	post := func(version int) *httptest.ResponseRecorder {
		t.Helper()
		input := w
		input.ExpectedPublishedVersion = version
		body, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/"+id+"/placements", bytes.NewReader(body)))
		return response
	}
	for _, version := range []int{0, 1} {
		response := post(version)
		if response.Code != http.StatusConflict {
			t.Fatalf("HTTP stale/omitted version %d: %d %s", version, response.Code, response.Body.String())
		}
	}
	retained, err = repo.ListPlacements(ctx, id, 1, 100)
	if err != nil || len(retained.Items) != 1 {
		t.Fatalf("HTTP stale write changed placements: %+v %v", retained, err)
	}
	response := post(2)
	if response.Code != http.StatusCreated {
		t.Fatalf("HTTP refreshed version: %d %s", response.Code, response.Body.String())
	}
	var output struct {
		Placement assessment.Placement `json:"placement"`
	}
	err = json.Unmarshal(response.Body.Bytes(), &output)
	v2 := output.Placement
	if err != nil || v2.AssessmentVersion != 2 {
		t.Fatalf("historical placement prevented v2 creation: %+v %v", v2, err)
	}
	if _, err = repo.CreatePlacement(ctx, actor, id, w); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("duplicate v2 placement accepted: %v", err)
	}
	staff, err := repo.ListPlacements(ctx, id, 1, 100)
	if err != nil || len(staff.Items) != 2 {
		t.Fatalf("historical staff placement not retained: %+v %v", staff, err)
	}
	afterActivation, err := repo.ListLearnerPlacements(ctx, actor, q)
	if err != nil || len(afterActivation.Items) != 2 {
		t.Fatalf("v2 activation missing: %+v %v", afterActivation, err)
	}
	for _, row := range afterActivation.Items {
		if row.AssessmentID == id && (row.AssessmentVersion != 2 || row.PlacementID != v2.ID) {
			t.Fatalf("wrong learner version after publication: %+v", row)
		}
	}
	whole, err := repo.ListLearnerPlacements(ctx, actor, assessment.LearnerPlacementQuery{Page: 1, Limit: 10, Slot: assessment.PlacementCourse, PathID: path, SubjectID: sub, CourseID: course})
	if err != nil || len(whole.Items) != 0 {
		t.Fatalf("lesson placements leaked into whole course: %+v %v", whole, err)
	}
}
