package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
)

type previewTestScope struct{}

func (previewTestScope) ValidateStudyPlanScope(context.Context, string, []string) (bool, error) {
	return true, nil
}
func (previewTestScope) ValidateStudyPlanCourses(context.Context, string, []string, []string) (bool, error) {
	return true, nil
}
func (previewTestScope) ListStudyPlanResources(context.Context, string, []string, []string, int) ([]content.StudyPlanResource, error) {
	return nil, errors.New("preview must not read unpinned content")
}

type previewTestAuth struct{}

func (previewTestAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	role := identity.RoleStudent
	switch token {
	case "student":
	case "teacher":
		role = identity.RoleTeacher
	default:
		return identityapp.Authenticated{}, errors.New("invalid test session")
	}
	return identityapp.Authenticated{User: identity.User{ID: ucStudent1, Roles: []identity.Role{role}}}, nil
}
func (previewTestAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "csrf" {
		return errors.New("invalid test csrf")
	}
	return nil
}

type previewTestCommerce struct {
	allow bool
	calls int
}

func (c *previewTestCommerce) CheckAssessmentAccess(_ context.Context, user, path, subject, course string, _ commerce.ContentType, _ bool) (commerce.AccessDecision, error) {
	c.calls++
	if user != ucStudent1 || path != ucPath || subject != ucSubject || course != "" {
		return commerce.AccessDecision{}, errors.New("invalid exact commerce scope")
	}
	return commerce.AccessDecision{Allowed: c.allow}, nil
}

// Actual repository SQL, catalog and HTTP handler; test authentication and
// commerce boundary are controlled fixtures, not production-session evidence.
func verifyStudyPlanPreviewHTTPPostgres(t *testing.T, ctx context.Context, db *pgxpool.Pool, repo *Repository) {
	t.Helper()
	if _, err := db.Exec(ctx, `ALTER TABLE assessment_learning_placements ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
 INSERT INTO assessment_learning_placements(id,assessment_id,assessment_version,slot,access_type,path_id,subject_id,is_visible,sort_order) VALUES
 ('51000000-0000-4000-8000-000000000071',`+quote(ucPractice)+`,1,'training','free',`+quote(ucPath)+`,`+quote(ucSubject)+`,true,4);
 `); err != nil {
		t.Fatal(err)
	}
	access := &previewTestCommerce{}
	svc := learningapp.NewStudyPlanService(nil, previewTestScope{}, previewTestScope{}, assessmentapp.NewStudyPlanCatalog(repo, access))
	handler := learninghttp.NewStudyPlans(svc, previewTestAuth{})
	payload := `{"name":"Preview","pathId":"` + ucPath + `","subjectIds":["` + ucSubject + `"],"startDate":"2026-12-28","endDate":"2026-12-28","dailyMinutes":15,"preferredStartTime":"23:50"}`
	call := func(token, csrf, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/preview", strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("X-CSRF-Token", csrf)
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, req)
		return recorder
	}
	check := func(wantScheduled, wantUntimed int) learningapp.StudyPlanPreview {
		t.Helper()
		w := call("student", "csrf", payload)
		var result learningapp.StudyPlanPreview
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil || w.Header().Get("Cache-Control") != "private, no-store" || len(result.Scheduled) != wantScheduled || result.OmittedUntimed != wantUntimed || !result.PreviewOnly {
			t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
		}
		return result
	}
	first := check(1, 1)
	if first.Scheduled[0].PlacementID != ucTestsPlacement || first.Scheduled[0].AssessmentVersion != 1 || first.Scheduled[0].DurationMinutes != 10 || first.Scheduled[0].Time != "23:50" {
		t.Fatalf("%+v", first)
	}
	for _, bad := range []struct {
		token, csrf, body string
		status            int
	}{
		{"", "csrf", payload, 401}, {"teacher", "csrf", payload, 403}, {"student", "bad", payload, 403},
		{"student", "csrf", strings.TrimSuffix(payload, "}") + `,"priority":999}`, 400},
	} {
		if w := call(bad.token, bad.csrf, bad.body); w.Code != bad.status {
			t.Fatalf("want %d got %d %s", bad.status, w.Code, w.Body.String())
		}
	}
	if _, err := db.Exec(ctx, `UPDATE assessment_learning_placements SET access_type='paid' WHERE id=$1`, ucTestsPlacement); err != nil {
		t.Fatal(err)
	}
	check(0, 1)
	if access.calls != 1 {
		t.Fatalf("paid placement did not use canonical commerce boundary: %d", access.calls)
	}
	access.allow = true
	check(1, 1)
	if _, err := db.Exec(ctx, `UPDATE subjects SET presentation='{"settings":{"showTests":false}}' WHERE id=$1`, ucSubject); err != nil {
		t.Fatal(err)
	}
	check(0, 1)
	if _, err := db.Exec(ctx, `UPDATE subjects SET presentation='{}' WHERE id=$1`, ucSubject); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE assessments SET school_draft_school_id=$1 WHERE id=$2`, ucOtherSubject, ucNormalExam); err != nil {
		t.Fatal(err)
	}
	check(0, 1)
}
