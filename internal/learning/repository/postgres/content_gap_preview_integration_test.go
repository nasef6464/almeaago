package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

type gapTxRepo struct {
	learningapp.Repository
	tx pgx.Tx
}

func (r gapTxRepo) ReadContentGapPreviewInventory(ctx context.Context, actor string, in learningapp.ContentGapPreviewInput, ids []string) ([]learningapp.ContentGapInventoryRow, error) {
	return readContentGapPreviewInventory(ctx, r.tx, actor, in, ids)
}

type gapHTTPAuth struct {
	actor identity.User
	csrf  bool
}

func (a gapHTTPAuth) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{User: a.actor}, nil
}
func (a gapHTTPAuth) VerifyCSRF(identityapp.Authenticated, string) error {
	if a.csrf {
		return nil
	}
	return errors.New("bad csrf")
}
func TestContentGapPreviewHTTPPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable migrated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, e := pgx.Connect(ctx, dsn)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close(context.Background())
	tx, e := db.Begin(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer tx.Rollback(context.Background())
	get := func(sql string, args ...any) string {
		t.Helper()
		var id string
		if e := tx.QueryRow(ctx, sql, args...).Scan(&id); e != nil {
			t.Fatal(e)
		}
		return id
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, e := tx.Exec(ctx, sql, args...); e != nil {
			t.Fatal(e)
		}
	}
	path := get("INSERT INTO paths(code,name) VALUES('gap-preview-p','P') RETURNING id::text")
	subject := get("INSERT INTO subjects(path_id,code,name) VALUES($1,'gap-preview-s','S') RETURNING id::text", path)
	skill := get("INSERT INTO skills(subject_id,kind,code,name) VALUES($1,'main','a','A') RETURNING id::text", subject)
	other := get("INSERT INTO skills(subject_id,kind,code,name) VALUES($1,'main','b','B') RETURNING id::text", subject)
	admin := get("INSERT INTO users(email,name,password_hash) VALUES('gap-preview-admin@example.invalid','fixture','fixture') RETURNING id::text")
	exec("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", admin)
	goal := get("INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days) VALUES(uuidv7(),'v1',$1,'shadow-v1',3,30) RETURNING goal_id::text", path)
	exec("INSERT INTO readiness_goal_skills(goal_id,version,skill_id,weight) VALUES($1,'v1',$2,1)", goal, skill)
	exec("UPDATE readiness_goal_versions SET published_at=now(),published_by=$2 WHERE goal_id=$1 AND version='v1'", goal, admin)
	exec("INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days) VALUES($1,'draft',$2,'shadow-v1',3,30)", goal, path)
	exec("INSERT INTO readiness_goal_skills(goal_id,version,skill_id,weight) VALUES($1,'draft',$2,1)", goal, skill)
	for _, v := range []struct{ code, status string }{{"approved", "approved"}, {"draft", "draft"}, {"pending", "pending_review"}} {
		q := get("INSERT INTO questions(question_code,current_version,workflow_status,owner_type,path_id,subject_id) VALUES($1,1,$2,'platform',$3,$4) RETURNING id::text", "gap-preview-"+v.code, v.status, path, subject)
		exec("INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES($1,1,'mcq','Fixture')", q)
		exec("INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1,$2,'main')", q, skill)
	}
	for _, v := range []struct {
		name, status, relation string
		visible                bool
	}{{"visible", "approved", "target", true}, {"hidden", "approved", "target", false}, {"draft", "draft", "target", true}, {"secondary", "approved", "secondary", true}} {
		l := get("INSERT INTO lessons(path_id,subject_id,title,lesson_type,workflow_status,is_visible) VALUES($1,$2,$3,'text',$4,$5) RETURNING id::text", path, subject, v.name, v.status, v.visible)
		exec("INSERT INTO lesson_skill_links(lesson_id,skill_id,relation_type) VALUES($1,$2,$3)", l, skill, v.relation)
	}
	svc := learningapp.NewService(gapTxRepo{tx: tx}, nil)
	a := identity.User{ID: admin, Roles: []identity.Role{identity.RoleAdmin}}
	in := learningapp.ContentGapPreviewInput{GoalID: goal, GoalVersion: "v1", PathID: path, SubjectID: subject, BudgetMinutes: 30, Tasks: []learningapp.ContentGapPreviewTask{{SkillID: skill, Kind: learningapp.GapQuestionBank, Required: 2, EffortMinutes: 30, PriorityPoints: 5}, {SkillID: skill, Kind: learningapp.GapPublishedContent, Required: 2, EffortMinutes: 30, PriorityPoints: 3}}}
	run := func(in learningapp.ContentGapPreviewInput, a identity.User, csrf bool, want int) *httptest.ResponseRecorder {
		t.Helper()
		body, _ := json.Marshal(in)
		h := learninghttp.NewMasteryWithGoalCoverage(svc, nil, nil, gapHTTPAuth{actor: a, csrf: csrf})
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/admin/content-priority-preview", strings.NewReader(string(body))))
		if w.Code != want {
			t.Fatalf("%d %s", w.Code, w.Body.String())
		}
		return w
	}
	w := run(in, a, true, 200)
	var out learningapp.ContentGapPreviewResult
	if e = json.Unmarshal(w.Body.Bytes(), &out); e != nil || len(out.Tasks) != 2 || out.Tasks[0].Available != 1 || out.Tasks[1].Available != 1 || len(out.SelectedTaskIDs) != 1 || out.SelectedTaskIDs[0] != skill+":question_bank" {
		t.Fatalf("%+v %v", out, e)
	}
	in.GoalVersion = "draft"
	run(in, a, true, 404)
	in.GoalVersion = "v1"
	in.Tasks[0].SkillID = other
	run(in, a, true, 404)
	in.Tasks[0].SkillID = skill
	run(in, a, false, 403)
	a.Roles = []identity.Role{identity.RoleStudent}
	run(in, a, true, 403)
	a.Roles = []identity.Role{identity.RoleAdmin}
	exec("DELETE FROM user_roles WHERE user_id=$1 AND role='admin'", admin)
	run(in, a, true, 404)
}
