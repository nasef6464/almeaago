package realtimehttp

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/url"
	"os"
	"sort"
	"sync"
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

// A controlled loopback benchmark of the actual classroom HTTP handlers and
// PostgreSQL, with a fixed connection pool and bounded workers. Auth actors
// are synthetic; this is NOT a production/Render capacity benchmark.
func TestSixSchoolClassroomHTTPScalePostgres(t *testing.T) {
	dsn := os.Getenv("CLASSROOM_SCALE_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable local PostgreSQL")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	host := cfg.ConnConfig.Host
	if !(host == "localhost" || net.ParseIP(host) != nil && net.ParseIP(host).IsLoopback()) || len(cfg.ConnConfig.Fallbacks) != 0 {
		t.Fatal("local PostgreSQL only")
	}
	cfg.MaxConns = 12
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const schools = 6
	const students = 100
	const workers = 24
	type learner struct{ token, session string }
	auth := mapAuth{tokens: map[string]identity.User{}}
	var all []learner
	var schoolIDs, sessionIDs, classIDs, userIDs, contractIDs []string
	pathID, subjectID, questionID := newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID()
	defer func() {
		clean, c := context.WithTimeout(context.Background(), 20*time.Second)
		defer c()
		steps := []struct {
			sql  string
			args []any
		}{
			{`DELETE FROM classroom_responses WHERE session_id=ANY($1::uuid[])`, []any{sessionIDs}},
			{`DELETE FROM classroom_participants WHERE session_id=ANY($1::uuid[])`, []any{sessionIDs}},
			{`UPDATE classroom_sessions SET active_batch_id=NULL,active_question_ordinal=NULL WHERE id=ANY($1::uuid[])`, []any{sessionIDs}},
			{`DELETE FROM classroom_questions WHERE session_id=ANY($1::uuid[])`, []any{sessionIDs}},
			{`DELETE FROM classroom_batches WHERE session_id=ANY($1::uuid[])`, []any{sessionIDs}},
			{`DELETE FROM classroom_sessions WHERE id=ANY($1::uuid[])`, []any{sessionIDs}},
			{`DELETE FROM class_memberships WHERE class_id=ANY($1::uuid[])`, []any{classIDs}},
			{`DELETE FROM school_memberships WHERE school_id=ANY($1::uuid[])`, []any{schoolIDs}},
			{`DELETE FROM school_contract_modules WHERE contract_id=ANY($1::uuid[])`, []any{contractIDs}},
			{`DELETE FROM school_contracts WHERE id=ANY($1::uuid[])`, []any{contractIDs}},
			{`DELETE FROM classes WHERE id=ANY($1::uuid[])`, []any{classIDs}},
			{`DELETE FROM schools WHERE id=ANY($1::uuid[])`, []any{schoolIDs}},
			{`DELETE FROM users WHERE id=ANY($1::uuid[])`, []any{userIDs}},
			{`DELETE FROM question_options WHERE question_id=$1::uuid`, []any{questionID}},
		}
		for _, step := range steps {
			if _, e := db.Exec(clean, step.sql, step.args...); e != nil {
				t.Errorf("synthetic cleanup: %v", e)
			}
		}
		cleanTx, e := db.Begin(clean)
		if e != nil {
			t.Errorf("synthetic question cleanup: %v", e)
			return
		}
		defer cleanTx.Rollback(clean)
		for _, step := range []struct {
			sql string
			arg string
		}{
			{`DELETE FROM question_versions WHERE question_id=$1::uuid`, questionID},
			{`DELETE FROM questions WHERE id=$1::uuid`, questionID},
			{`DELETE FROM subjects WHERE id=$1::uuid`, subjectID},
			{`DELETE FROM paths WHERE id=$1::uuid`, pathID},
		} {
			if _, e = cleanTx.Exec(clean, step.sql, step.arg); e != nil {
				t.Errorf("synthetic question cleanup: %v", e)
				return
			}
		}
		if e = cleanTx.Commit(clean); e != nil {
			t.Errorf("synthetic question cleanup: %v", e)
		}

	}()
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, e := tx.Exec(ctx, sql, args...); e != nil {
			t.Fatal(e)
		}
	}
	exec(`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'Scale Path','active')`, pathID, "SCALE-"+pathID[:8])
	exec(`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'Scale Subject','active')`, subjectID, pathID, "SCALE-"+subjectID[:8])
	exec(`INSERT INTO questions(id,question_code,current_version,workflow_status,subject_id) VALUES($1::uuid,$2,1,'approved',$3::uuid)`, questionID, "SCALE-"+questionID[:8], subjectID)
	exec(`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,1,'mcq','2+2=?',1,'4')`, questionID)
	exec(`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'3'),($1::uuid,1,1,'4')`, questionID)
	for room := 0; room < schools; room++ {
		school, class, teacher, contract, session, batch := newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID(), newHTTPTestUUID()
		schoolIDs = append(schoolIDs, school)
		classIDs = append(classIDs, class)
		userIDs = append(userIDs, teacher)
		contractIDs = append(contractIDs, contract)
		sessionIDs = append(sessionIDs, session)
		exec(`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'Synthetic school','active')`, school, "SCALE-"+school[:8])
		exec(`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,'SCALE','Synthetic class','active')`, class, school)
		exec(`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'Synthetic teacher','not-a-password','active')`, teacher, teacher+"@example.invalid")
		exec(`INSERT INTO school_contracts(id,school_id,status) VALUES($1::uuid,$2::uuid,'active')`, contract, school)
		exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1::uuid,'SMART_CLASSROOM',true)`, contract)
		exec(`INSERT INTO classroom_sessions(id,school_id,class_id,subject_id,teacher_id,status,started_at,pin_hash,pin_expires_at) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'live',now()-interval '1 minute',md5($1::text)||md5('pin:'||$1::text),now()+interval '1 hour')`, session, school, class, subjectID, teacher)
		exec(`INSERT INTO classroom_batches(id,session_id,batch_number,started_at) VALUES($1::uuid,$2::uuid,1,now()-interval '1 minute')`, batch, session)
		exec(`INSERT INTO classroom_questions(session_id,ordinal,batch_id,question_id,question_version,published_at) VALUES($1::uuid,0,$2::uuid,$3::uuid,1,now()-interval '10 seconds')`, session, batch, questionID)
		exec(`UPDATE classroom_sessions SET active_batch_id=$2::uuid,active_question_ordinal=0 WHERE id=$1::uuid`, session, batch)
		ids := make([]string, students)
		for i := range ids {
			ids[i] = newHTTPTestUUID()
			all = append(all, learner{ids[i], session})
			auth.tokens[ids[i]] = identity.User{ID: ids[i], Roles: []identity.Role{identity.RoleStudent}}
		}
		userIDs = append(userIDs, ids...)
		exec(`INSERT INTO users(id,email,name,password_hash,status) SELECT id,id::text||'@example.invalid','Synthetic learner','not-a-password','active' FROM unnest($1::uuid[]) id`, ids)
		exec(`INSERT INTO school_memberships(school_id,user_id,role,status) SELECT $1::uuid,id,'student','active' FROM unnest($2::uuid[]) id`, school, ids)
		exec(`INSERT INTO class_memberships(class_id,user_id,status) SELECT $1::uuid,id,'active' FROM unnest($2::uuid[]) id`, class, ids)
		exec(`INSERT INTO classroom_participants(session_id,student_id,joined_at) SELECT $1::uuid,id,now()-interval '30 seconds' FROM unnest($2::uuid[]) id`, session, ids)
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	audit := operationsrepo.NewAuditWriter()
	svc := realtimeapp.NewService(realtimerepo.New(db, audit), organizationsrepo.New(db, audit), questionapp.NewClassroomReader(questionrepo.New(db, audit)), nil, "synthetic-scale-only")
	h := New(svc, auth, nil, "http://localhost")
	tokens := make([]string, len(all))
	run := func(label, method, suffix string, body any) {
		t.Helper()
		start := time.Now()
		dur := make([]time.Duration, len(all))
		sizes := make([]int, len(all))
		status := make([]int, len(all))
		valid := make([]bool, len(all))
		jobs := make(chan int)
		var wg sync.WaitGroup
		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for idx := range jobs {
					l := all[idx]
					beg := time.Now()
					path := "/sessions/" + l.session + suffix
					if suffix == "/current?stateToken=" {
						path += url.QueryEscape(tokens[idx])
					}
					rec := doReq(h, method, path, l.token, "valid-csrf", body)
					valid[idx] = true
					if suffix == "/current" || suffix == "/current?stateToken=" {
						var response struct {
							StateToken string          `json:"stateToken"`
							Unchanged  bool            `json:"unchanged"`
							State      json.RawMessage `json:"state"`
						}
						if e := json.Unmarshal(rec.Body.Bytes(), &response); e != nil {
							valid[idx] = false
						} else if suffix == "/current" {
							tokens[idx] = response.StateToken
							valid[idx] = response.StateToken != "" && len(response.State) > 0
						} else {
							valid[idx] = response.Unchanged && len(response.State) == 0 && rec.Body.Len() < 240
						}
					}
					dur[idx] = time.Since(beg)
					sizes[idx] = rec.Body.Len()
					status[idx] = rec.Code
				}
			}()
		}
		for i := range all {
			jobs <- i
		}
		close(jobs)
		wg.Wait()
		bytes := 0
		for i, n := range status {
			if n != http.StatusOK || !valid[i] {
				t.Fatalf("%s request %d returned %d", label, i, n)
			}
			bytes += sizes[i]
		}
		sort.Slice(dur, func(i, j int) bool { return dur[i] < dur[j] })
		t.Logf("%s: %d requests, %d workers, %d DB max connections; p50=%s p95=%s wall=%s body bytes=%d", label, len(all), workers, cfg.MaxConns, dur[len(dur)/2].Round(time.Millisecond), dur[len(dur)*95/100].Round(time.Millisecond), time.Since(start).Round(time.Millisecond), bytes)
	}
	run("school-scale current", http.MethodGet, "/current", nil)
	run("school-scale unchanged current", http.MethodGet, "/current?stateToken=", nil)
	run("school-scale answers", http.MethodPut, "/answers/0", map[string]any{"selectedOptionIndex": 1})
	var count int
	if err = db.QueryRow(ctx, `SELECT count(*)::int FROM classroom_responses WHERE session_id=ANY($1::uuid[]) AND is_correct`, sessionIDs).Scan(&count); err != nil || count != schools*students {
		t.Fatalf("expected %d scoped persisted correct responses, got %d %v", schools*students, count, err)
	}
	t.Log("600 synthetic students in six isolated classes completed actual PostgreSQL HTTP current and answer writes")
}
