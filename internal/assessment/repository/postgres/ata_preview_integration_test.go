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
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type ataPreviewAuth struct{}

func (ataPreviewAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	role := identity.RoleAdmin
	switch token {
	case "admin":
	case "student":
		role = identity.RoleStudent
	default:
		return identityapp.Authenticated{}, errors.New("invalid test session")
	}
	return identityapp.Authenticated{User: identity.User{ID: "00000000-0000-0000-0000-000000000001", Roles: []identity.Role{role}}}, nil
}
func (ataPreviewAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "csrf" {
		return errors.New("invalid csrf")
	}
	return nil
}

// Uses real migrated question/version/bank tables and canonical published
// views, in an isolated transaction rolled back after preview assertions.
func verifyATAPreviewHTTPPostgres(t *testing.T, ctx context.Context, db *pgxpool.Pool) {
	t.Helper()
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	path := "00000000-0000-0000-0000-000000000003"
	subject := "00000000-0000-0000-0000-000000000004"
	skillA := "00000000-0000-0000-0000-000000000010"
	skillB := "00000000-0000-0000-0000-000000000011"
	bank := "00000000-0000-0000-0000-000000000191"
	qA := "00000000-0000-0000-0000-000000000192"
	qB := "00000000-0000-0000-0000-000000000193"
	passage := "00000000-0000-0000-0000-000000000194"
	draft := "00000000-0000-0000-0000-000000000195"
	unscorable := "00000000-0000-0000-0000-000000000196"
	private := "00000000-0000-0000-0000-000000000197"
	ids := []string{qA, qB, passage, draft, unscorable, private}
	if _, err = tx.Exec(ctx, `INSERT INTO question_collections(id,path_id,subject_id,name,color,show_exams) VALUES($1,$2,$3,'ATA test','blue',true)`, bank, path, subject); err != nil {
		t.Fatal(err)
	}
	for i, id := range ids {
		status := "approved"
		if id == draft {
			status = "draft"
		}
		if _, err = tx.Exec(ctx, `INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES($1::uuid,'ATA-'||($1::uuid)::text,$2,$3,$4)`, id, path, subject, status); err != nil {
			t.Fatal(err)
		}
		if id == private {
			if _, err = tx.Exec(ctx, `UPDATE questions SET owner_type='teacher',owner_id='00000000-0000-0000-0000-000000000001' WHERE id=$1`, id); err != nil {
				t.Fatal(err)
			}
		}
		meta := "{}"
		if id == passage {
			meta = `{"passage":"reading group unavailable"}`
		}
		if _, err = tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,source_meta) VALUES($1,1,'mcq','ATA fixture',0,$2::jsonb)`, id, meta); err != nil {
			t.Fatal(err)
		}
		skill := skillA
		if i == 1 {
			skill = skillB
		}
		if _, err = tx.Exec(ctx, `INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1,$2,'main')`, id, skill); err != nil {
			t.Fatal(err)
		}
		if id != unscorable {
			if _, err = tx.Exec(ctx, `INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'yes'),($1,1,1,'no')`, id); err != nil {
				t.Fatal(err)
			}
		}
		if _, err = tx.Exec(ctx, `INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id) VALUES($1,$2,$3,$4)`, bank, id, path, subject); err != nil {
			t.Fatal(err)
		}
	}
	repo := &Repository{db: tx}
	handler := assessmenthttp.New(assessmentapp.NewService(repo), ataPreviewAuth{})
	payload := `{"pathId":"` + path + `","subjectId":"` + subject + `","collectionId":"` + bank + `","count":2,"skillQuotas":[{"skillId":"` + skillA + `","count":1},{"skillId":"` + skillB + `","count":1}]}`
	call := func(token, csrf, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/ata-preview", strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+token)
		r.Header.Set("X-CSRF-Token", csrf)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	check := func(status assessmentapp.ATAStatus, count int) {
		t.Helper()
		w := call("admin", "csrf", payload)
		var result assessmentapp.ATAPreview
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil || result.Status != status || len(result.Questions) != count || !result.PreviewOnly || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%d %s", w.Code, w.Body.String())
		}
		if count == 2 && (result.CandidateCount != 2 || result.Questions[0].QuestionID != qA || result.Questions[1].QuestionID != qB || result.Questions[0].QuestionVersion != 1) {
			t.Fatalf("%+v", result)
		}
		if strings.Contains(w.Body.String(), "correctOption") || strings.Contains(w.Body.String(), "points") {
			t.Fatal("preview returned answer/scoring data")
		}
	}
	var before, after int
	if err = tx.QueryRow(ctx, `SELECT count(*) FROM assessments`).Scan(&before); err != nil {
		t.Fatal(err)
	}
	check(assessmentapp.ATAFeasible, 2)
	for _, bad := range []struct {
		token, csrf, body string
		status            int
	}{
		{"", "csrf", payload, 401}, {"student", "csrf", payload, 403}, {"admin", "bad", payload, 403},
		{"admin", "csrf", strings.TrimSuffix(payload, "}") + `,"candidateIds":[]}`, 400},
		{"admin", "csrf", strings.Replace(payload, subject, "00000000-0000-0000-0000-000000000199", 1), 400},
	} {
		if w := call(bad.token, bad.csrf, bad.body); w.Code != bad.status {
			t.Fatalf("want %d got %d %s", bad.status, w.Code, w.Body.String())
		}
	}
	if _, err = tx.Exec(ctx, `UPDATE question_collections SET show_exams=false WHERE id=$1`, bank); err != nil {
		t.Fatal(err)
	}
	if w := call("admin", "csrf", payload); w.Code != 400 {
		t.Fatalf("hidden bank accepted: %d %s", w.Code, w.Body.String())
	}
	if _, err = tx.Exec(ctx, `UPDATE question_collections SET show_exams=true WHERE id=$1`, bank); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `UPDATE questions SET workflow_status='pending_review' WHERE id=$1`, qB); err != nil {
		t.Fatal(err)
	}
	check(assessmentapp.ATAInfeasible, 0)
	if err = tx.QueryRow(ctx, `SELECT count(*) FROM assessments`).Scan(&after); err != nil || before != after {
		t.Fatalf("preview persisted draft: %d %d %v", before, after, err)
	}
}
