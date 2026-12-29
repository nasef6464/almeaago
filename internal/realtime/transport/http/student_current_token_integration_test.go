package realtimehttp

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	organizationsrepo "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	questionrepo "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
	realtimerepo "github.com/nasef6464/almeaago/internal/realtime/repository/postgres"
)

func TestClassroomStudentCurrentConditionalHTTPPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	school, class, contract, path, subject, question, sid, batch := newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID()
	teacher, student, other, stranger := newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	defer func() {
		c := context.Background()
		for _, q := range []string{
			"DELETE FROM classroom_responses WHERE session_id=$1", "DELETE FROM classroom_participants WHERE session_id=$1",
			"UPDATE classroom_sessions SET active_batch_id=NULL,active_question_ordinal=NULL WHERE id=$1",
			"DELETE FROM classroom_questions WHERE session_id=$1", "DELETE FROM classroom_batches WHERE session_id=$1", "DELETE FROM classroom_sessions WHERE id=$1",
		} {
			_, _ = db.Exec(c, q, sid)
		}
		_, _ = db.Exec(c, "DELETE FROM question_options WHERE question_id=$1", question)
		if tx, e := db.Begin(c); e == nil {
			_, _ = tx.Exec(c, "DELETE FROM question_versions WHERE question_id=$1", question)
			_, _ = tx.Exec(c, "DELETE FROM questions WHERE id=$1", question)
			_ = tx.Commit(c)
		}
		_, _ = db.Exec(c, "DELETE FROM teaching_assignments WHERE school_id=$1", school)
		_, _ = db.Exec(c, "DELETE FROM class_memberships WHERE class_id=$1", class)
		_, _ = db.Exec(c, "DELETE FROM school_memberships WHERE school_id=$1", school)
		_, _ = db.Exec(c, "DELETE FROM school_contract_modules WHERE contract_id=$1", contract)
		_, _ = db.Exec(c, "DELETE FROM school_contracts WHERE id=$1", contract)
		_, _ = db.Exec(c, "DELETE FROM classes WHERE id=$1", class)
		_, _ = db.Exec(c, "DELETE FROM schools WHERE id=$1", school)
		_, _ = db.Exec(c, "DELETE FROM subjects WHERE id=$1", subject)
		_, _ = db.Exec(c, "DELETE FROM paths WHERE id=$1", path)
		_, _ = db.Exec(c, "DELETE FROM users WHERE id=ANY($1::uuid[])", []string{teacher, student, other, stranger})
	}()
	for n, role := range map[string]string{teacher: "teacher", student: "student", other: "student", stranger: "student"} {
		exec("INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Fixture','x')", n, n+"@example.invalid")
		exec("INSERT INTO user_roles(user_id,role) VALUES($1,$2)", n, role)
	}
	exec("INSERT INTO schools(id,code,name) VALUES($1,$2,'Fixture')", school, "S-"+school[:8])
	exec("INSERT INTO classes(id,school_id,code,name) VALUES($1,$2,$3,'Fixture')", class, school, "C-"+class[:8])
	exec("INSERT INTO school_contracts(id,school_id,status) VALUES($1,$2,'active')", contract, school)
	exec("INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SMART_CLASSROOM',true)", contract)
	exec("INSERT INTO paths(id,code,name) VALUES($1,$2,'Fixture')", path, "P-"+path[:8])
	exec("INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,$3,'Fixture')", subject, path, "S-"+subject[:8])
	exec("INSERT INTO school_memberships(school_id,user_id,role) VALUES($1,$2,'teacher'),($1,$3,'student'),($1,$4,'student')", school, teacher, student, other)
	exec("INSERT INTO class_memberships(class_id,user_id,status) VALUES($1,$2,'active'),($1,$3,'active')", class, student, other)
	exec("INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id) VALUES($1,$2,$3,$4)", school, teacher, class, subject)
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "INSERT INTO questions(id,question_code,current_version,workflow_status,path_id,subject_id) VALUES($1,$2,1,'approved',$3,$4)", question, "Q-"+question[:8], path, subject); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, "INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1,1,'mcq','Fixture stem',1,'Fixture solution')", question); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, "INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'a'),($1,1,1,'b')", question); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO classroom_sessions(id,school_id,class_id,subject_id,teacher_id,status,published_mode,pin_hash,pin_expires_at,started_at)
	VALUES($1,$2,$3,$4,$5,'live','single',repeat('a',64),now()+interval '1 hour',now())`, sid, school, class, subject, teacher)
	exec("INSERT INTO classroom_batches(id,session_id,batch_number,label) VALUES($1,$2,1,'Fixture')", batch, sid)
	exec("INSERT INTO classroom_questions(session_id,ordinal,batch_id,question_id,question_version) VALUES($1,0,$2,$3,1)", sid, batch, question)
	exec("INSERT INTO classroom_participants(session_id,student_id,joined_at,attendance_status) VALUES($1,$2,now(),'present'),($1,$3,now(),'present')", sid, student, other)

	audit := operationsrepo.NewAuditWriter()
	svc := realtimeapp.NewService(realtimerepo.New(db, audit), organizationsrepo.New(db, audit), questionapp.NewClassroomReader(questionrepo.New(db, audit)), nil, "conditional-test-secret")
	auth := mapAuth{tokens: map[string]identity.User{"student": {ID: student, Roles: []identity.Role{identity.RoleStudent}}, "other": {ID: other, Roles: []identity.Role{identity.RoleStudent}}, "stranger": {ID: stranger, Roles: []identity.Role{identity.RoleStudent}}, "teacher": {ID: teacher, Roles: []identity.Role{identity.RoleTeacher}}}}
	h := New(svc, auth, nil, "http://127.0.0.1:5181")
	url := "/sessions/" + sid + "/current"
	type response struct {
		StateToken string    `json:"stateToken"`
		Unchanged  bool      `json:"unchanged"`
		ServerNow  time.Time `json:"serverNow"`
		State      *struct {
			Status    string
			Questions []struct {
				Text                string
				SelectedOptionIndex *int
				Revealed            bool
				CorrectOptionIndex  *int
			}
			Challenge *struct{ Expired bool }
		}
	}
	get := func(actor, prior string, want int) response {
		t.Helper()
		p := url
		if prior != "" {
			p += "?stateToken=" + prior
		}
		rec := doReq(h, http.MethodGet, p, actor, "", nil)
		if rec.Code != want {
			t.Fatalf("%s current got %d want %d: %s", actor, rec.Code, want, rec.Body.String())
		}
		var v response
		if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
			t.Fatal(err)
		}
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Error("current response must never cache")
		}
		if v.Unchanged && (v.State != nil || v.ServerNow.IsZero() || len(rec.Body.Bytes()) > 240) {
			t.Errorf("not compact unchanged: %s", rec.Body.String())
		}
		return v
	}
	first := get("student", "", 200)
	if len(first.StateToken) != 64 || first.State == nil {
		t.Fatalf("initial GET must provide token and full state: %+v", first)
	}
	unchanged := func(token string) {
		t.Helper()
		v := get("student", token, 200)
		if !v.Unchanged || v.StateToken != token {
			t.Fatalf("expected unchanged, got %+v", v)
		}
	}
	changed := func(prior string) response {
		t.Helper()
		v := get("student", prior, 200)
		if v.Unchanged || v.State == nil || v.StateToken == prior || len(v.StateToken) != 64 {
			t.Fatalf("expected changed, got %+v", v)
		}
		return v
	}
	unchanged(first.StateToken)
	if len(first.State.Questions) != 0 {
		t.Fatal("unpublished question leaked")
	}
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/publish/0", "teacher", "valid-csrf", nil); rec.Code != 200 {
		t.Fatal(rec.Code, rec.Body.String())
	}
	first = changed(first.StateToken)
	if len(first.State.Questions) != 1 || first.State.Questions[0].CorrectOptionIndex != nil {
		t.Fatal("publish did not invalidate or leaked solution")
	}
	unchanged(first.StateToken)
	if second := get("other", first.StateToken, 200); second.Unchanged || second.StateToken == first.StateToken || second.State == nil {
		t.Fatal("token crossed learner")
	}
	get("stranger", first.StateToken, 403)
	get("teacher", first.StateToken, 403)
	exec("UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1", contract)
	get("student", first.StateToken, 403)
	exec("UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1", contract)
	exec("UPDATE class_memberships SET status='revoked' WHERE class_id=$1 AND user_id=$2", class, student)
	get("student", first.StateToken, 403)
	exec("UPDATE class_memberships SET status='active' WHERE class_id=$1 AND user_id=$2", class, student)
	exec("UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2", school, student)
	get("student", first.StateToken, 403)
	exec("UPDATE school_memberships SET status='active' WHERE school_id=$1 AND user_id=$2", school, student)
	exec("UPDATE classroom_participants SET joined_at=NULL WHERE session_id=$1 AND student_id=$2", sid, student)
	get("student", first.StateToken, 403)
	exec("UPDATE classroom_participants SET joined_at=now() WHERE session_id=$1 AND student_id=$2", sid, student)
	answer := func(actor string, index int) {
		t.Helper()
		rec := doReq(h, http.MethodPut, "/sessions/"+sid+"/answers/0", actor, "valid-csrf", map[string]int{"selectedOptionIndex": index})
		if rec.Code != 200 {
			t.Fatal(rec.Code, rec.Body.String())
		}
	}
	answer("other", 1)
	unchanged(first.StateToken)
	answer("student", 1)
	next := changed(first.StateToken)
	if next.State.Questions[0].SelectedOptionIndex == nil || *next.State.Questions[0].SelectedOptionIndex != 1 {
		t.Fatal("own answer not returned")
	}
	unchanged(next.StateToken)
	answer("student", 0)
	next = changed(next.StateToken)
	if *next.State.Questions[0].SelectedOptionIndex != 0 {
		t.Fatal("own changed answer not returned")
	}
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/reveal/0", "teacher", "valid-csrf", nil); rec.Code != 200 {
		t.Fatal(rec.Code, rec.Body.String())
	}
	next = changed(next.StateToken)
	if !next.State.Questions[0].Revealed || next.State.Questions[0].CorrectOptionIndex == nil {
		t.Fatal("reveal not returned")
	}
	exec("UPDATE question_versions SET text_content='Repaired stem' WHERE question_id=$1 AND version=1", question)
	next = changed(next.StateToken)
	if next.State.Questions[0].Text != "Repaired stem" {
		t.Fatal("pinned content repair not returned")
	}
	exec("UPDATE question_options SET option_text='Repaired option' WHERE question_id=$1 AND version=1 AND option_index=0", question)
	next = changed(next.StateToken)
	unchanged(next.StateToken)
	exec("UPDATE classroom_batches SET competition_enabled=true,challenge_duration_seconds=60,timer_started_at=now()-interval '59 seconds',timer_ends_at=now()+interval '1 second' WHERE id=$1", batch)
	next = changed(next.StateToken)
	if next.State.Challenge == nil || next.State.Challenge.Expired {
		t.Fatal("active timer not returned")
	}
	time.Sleep(1100 * time.Millisecond)
	next = changed(next.StateToken)
	if next.State.Challenge == nil || !next.State.Challenge.Expired {
		t.Fatal("timer expiry must invalidate token")
	}
	exec("UPDATE classroom_sessions SET status='ended',ended_at=now(),revision=revision+1 WHERE id=$1", sid)
	final := get("student", next.StateToken, 200)
	if final.Unchanged || final.State == nil || final.State.Status != "ended" || len(final.State.Questions) != 0 {
		t.Fatal("terminal state not returned")
	}
}
