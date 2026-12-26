package postgres

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// A written question update must replace the legacy clipped image in
// assessments that pinned the old version, while assessment versions with
// attempts keep their pinned contract.
func TestWrittenPinRefreshMigrationPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	u, err := url.Parse(dsn)
	if err != nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost") {
		t.Fatal("requires isolated loopback PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	schema := fmt.Sprintf("written_pin_test_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer root.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(files)
	for _, file := range files {
		if filepath.Base(file) == "000103_refresh_written_question_pins.up.sql" {
			continue // applied below, after seeding legacy pins
		}
		body, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(body)); e != nil {
			t.Fatalf("%s: %v", file, e)
		}
	}
	seed := `
INSERT INTO paths(id,code,name) VALUES ('10000000-0000-4000-8000-000000000001','tah','تحصيلي');
INSERT INTO subjects(id,path_id,code,name) VALUES ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','MATH','رياضيات');
INSERT INTO assets(id,object_key,public_url,mime_type,size_bytes) VALUES
 ('10000000-0000-4000-8000-000000000010','legacy/q1.png','https://example.invalid/legacy.png','image/png',10),
 ('10000000-0000-4000-8000-000000000011','questions/q1-figure.png','https://example.invalid/figure.png','image/png',10);
INSERT INTO questions(id,question_code,current_version,workflow_status,path_id,subject_id)
 VALUES ('10000000-0000-4000-8000-000000000020','TAH-MATH-Q1',2,'approved','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
INSERT INTO question_versions(question_id,version,question_type,text_content,image_asset_id,options_embedded_in_image,correct_option_index)
 VALUES ('10000000-0000-4000-8000-000000000020',1,'mcq','','10000000-0000-4000-8000-000000000010',true,0);
INSERT INTO question_versions(question_id,version,question_type,text_content,image_asset_id,options_embedded_in_image,correct_option_index,source_meta)
 VALUES ('10000000-0000-4000-8000-000000000020',2,'mcq','نص مكتوب','10000000-0000-4000-8000-000000000011',false,1,'{"writtenUpdate":{"questionNumber":1}}'::jsonb);
INSERT INTO assessments(id,assessment_code,owner_type,workflow_status,current_version,published_version,is_published)
 VALUES ('10000000-0000-4000-8000-000000000030','FRESH','platform','approved',1,1,true),
        ('10000000-0000-4000-8000-000000000031','ATTEMPTED','platform','approved',1,1,true);
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at)
 VALUES ('10000000-0000-4000-8000-000000000030',1,'جديد','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','normal','exam','published',now()),
        ('10000000-0000-4000-8000-000000000031',1,'له محاولة','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','normal','exam','published',now());
INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order,points)
 VALUES ('10000000-0000-4000-8000-000000000030',1,'10000000-0000-4000-8000-000000000020',1,1,1),
        ('10000000-0000-4000-8000-000000000031',1,'10000000-0000-4000-8000-000000000020',1,1,1);
INSERT INTO users(id,email,password_hash,name) VALUES ('10000000-0000-4000-8000-000000000040','student@example.invalid','x','طالب');
INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,attempt_number,status)
 VALUES ('10000000-0000-4000-8000-000000000031',1,'10000000-0000-4000-8000-000000000040',1,'in_progress');
INSERT INTO question_options(question_id,version,option_index,option_text)
 SELECT '10000000-0000-4000-8000-000000000020',v,i,'option' FROM generate_series(1,2) v CROSS JOIN generate_series(0,1) i;
INSERT INTO paths(id,code,name,presentation) VALUES('10000000-0000-4000-8000-000000000008','hidden-parent','Hidden parent','{"isVisible":false}');
INSERT INTO paths(id,code,name,parent_path_id) VALUES('10000000-0000-4000-8000-000000000009','visible-child','Visible child','10000000-0000-4000-8000-000000000008');
INSERT INTO levels(id,path_id,code,name,presentation) VALUES('10000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000001','hidden-level','Hidden level','{"isVisible":false}');
INSERT INTO subjects(id,path_id,code,name,status,presentation,level_id) VALUES
 ('10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','other-subject','Other','active','{}',NULL),
 ('10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','hidden-subject','Hidden subject','active','{"isVisible":false}',NULL),
 ('10000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001','inactive-subject','Inactive subject','inactive','{}',NULL),
 ('10000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000001','level-subject','Level subject','active','{}','10000000-0000-4000-8000-000000000006'),
 ('10000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000009','child-subject','Child subject','active','{}',NULL);
INSERT INTO schools(id,code,name) VALUES('10000000-0000-4000-8000-000000000070','PIN-SCHOOL','School');
`
	if _, err = db.Exec(ctx, seed); err != nil {
		t.Fatal(err)
	}
	body, err := os.ReadFile("../../../../migrations/000103_refresh_written_question_pins.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	down, err := os.ReadFile("../../../../migrations/000103_refresh_written_question_pins.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	id := func(n int) string { return fmt.Sprintf("10000000-0000-4000-8000-%012d", n) }
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, e := db.Exec(ctx, sql, args...); e != nil {
			t.Fatal(e)
		}
	}
	// Question publication fixtures clone image, text, option and answer-key
	// shapes. Each fixture uses a separate bank identity to avoid cross-test effects.
	question := func(n, path, subject int, status string) {
		tx, e := db.Begin(ctx)
		if e != nil {
			t.Fatal(e)
		}
		defer tx.Rollback(ctx)
		write := func(sql string, args ...any) {
			t.Helper()
			if _, e := tx.Exec(ctx, sql, args...); e != nil {
				t.Fatal(e)
			}
		}
		write(`INSERT INTO questions(id,question_code,current_version,workflow_status,path_id,subject_id) VALUES($1,$2,2,$3,$4,$5)`, id(n), fmt.Sprintf("PIN-Q-%d", n), status, id(path), id(subject))
		write(`INSERT INTO question_versions(question_id,version,question_type,text_content,image_asset_id,options_embedded_in_image,correct_option_index,source_meta)
		SELECT $1,version,question_type,text_content,image_asset_id,options_embedded_in_image,correct_option_index,source_meta FROM question_versions WHERE question_id=$2`, id(n), id(20))
		write(`INSERT INTO question_options(question_id,version,option_index,option_text) SELECT $1,version,option_index,option_text FROM question_options WHERE question_id=$2`, id(n), id(20))
		if e = tx.Commit(ctx); e != nil {
			t.Fatal(e)
		}
	}
	for _, f := range []struct {
		n, path, subject int
		status           string
	}{
		{21, 1, 2, "pending_review"}, {22, 1, 2, "rejected"}, {23, 1, 2, "draft"}, {24, 1, 3, "approved"}, {25, 1, 2, "approved"}, {26, 1, 2, "approved"},
		{71, 1, 4, "approved"}, {72, 1, 5, "approved"}, {73, 1, 7, "approved"}, {74, 9, 12, "approved"},
	} {
		question(f.n, f.path, f.subject, f.status)
	}
	exec(`DELETE FROM question_options WHERE question_id=$1 AND version=2 AND option_index=1`, id(25))
	exec(`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,source_meta)
	 VALUES($1,3,'mcq','pending text',0,'{"writtenUpdate":{}}')`, id(26))
	exec(`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,3,0,'pending')`, id(26))
	exec(`INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES($1,2,$2,$3)`, id(26), id(1), id(2))
	exec(`UPDATE questions SET current_version=3,published_version=2,workflow_status='pending_review' WHERE id=$1`, id(26))
	definition := func(n, path, subject, q int) {
		tx, e := db.Begin(ctx)
		if e != nil {
			t.Fatal(e)
		}
		defer tx.Rollback(ctx)
		for _, step := range []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO assessments(id,assessment_code,owner_type,workflow_status,current_version,published_version,is_published) VALUES($1,$2,'platform','approved',1,1,true)`, []any{id(n), fmt.Sprintf("PIN-A-%d", n)}},
			{`INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at) VALUES($1,1,'Fixture',$2,$3,'normal','exam','published',now())`, []any{id(n), id(path), id(subject)}},
			{`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES($1,1,$2,1)`, []any{id(n), id(q)}},
		} {
			if _, e = tx.Exec(ctx, step.sql, step.args...); e != nil {
				t.Fatal(e)
			}
		}
		if e = tx.Commit(ctx); e != nil {
			t.Fatal(e)
		}
	}
	for _, f := range []struct{ n, path, subject, q int }{
		{32, 1, 2, 21}, {33, 1, 2, 22}, {34, 1, 2, 23}, {35, 1, 2, 24}, {36, 1, 2, 25}, {37, 1, 2, 26}, {38, 1, 2, 20}, {39, 1, 2, 20},
		{41, 1, 2, 20}, {42, 1, 2, 20}, {43, 1, 2, 20}, {44, 1, 2, 20}, {45, 1, 2, 20}, {46, 1, 2, 20}, {47, 1, 2, 20}, {48, 1, 2, 20}, {49, 1, 4, 71},
		{50, 1, 2, 20}, {51, 1, 5, 72}, {52, 1, 7, 73}, {53, 9, 12, 74},
	} {
		definition(f.n, f.path, f.subject, f.q)
	}
	exec(`UPDATE assessments SET is_published=false,published_version=NULL,workflow_status='draft' WHERE id=$1`, id(39))
	exec(`UPDATE assessment_versions SET version_status='draft',published_at=NULL WHERE assessment_id=$1`, id(39))
	exec(`UPDATE assessment_versions SET access_type='private' WHERE assessment_id=$1`, id(41))
	exec(`UPDATE assessments SET owner_type='school',owner_school_id=$2 WHERE id=$1`, id(45), id(70))
	exec(`UPDATE assessments SET school_draft_school_id=$2 WHERE id=$1`, id(46), id(70))
	exec(`UPDATE assessments SET owner_type='teacher',owner_user_id=$2 WHERE id=$1`, id(47), id(40))
	exec(`UPDATE assessments SET is_visible=false WHERE id=$1`, id(48))
	exec(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at)
	 VALUES($1,2,'Current',$2,$3,'normal','exam','published',now())`, id(50), id(1), id(2))
	exec(`UPDATE assessment_versions SET version_status='superseded' WHERE assessment_id=$1 AND version=1`, id(50))
	exec(`UPDATE assessments SET current_version=2,published_version=2 WHERE id=$1`, id(50))
	exec(`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES($1,2,$2,1)`, id(50), id(20))
	for _, f := range []struct {
		session, assessment int
		code                string
	}{{60, 38, "attempted-public"}, {61, 43, "new-public"}, {62, 44, "race-public"}} {
		exec(`INSERT INTO assessment_sessions(id,assessment_id,assessment_version,channel,session_code,status,created_by) VALUES($1,$2,1,'public',$3,'active',$4)`, id(f.session), id(f.assessment), f.code, id(40))
	}
	exec(`INSERT INTO assessment_public_attempts(session_id,assessment_id,assessment_version,participant_key_hash,attempt_number,start_key) VALUES($1,$2,1,decode('abcd','hex'),1,'prior-public')`, id(60), id(38))
	exec(`UPDATE assessment_attempts SET status='submitted',submitted_at=clock_timestamp(),submission_key='prior-learner-result' WHERE assessment_id=$1`, id(31))
	exec(`UPDATE assessment_public_attempts SET status='submitted',submitted_at=clock_timestamp(),submission_key='prior-public-result' WHERE start_key='prior-public'`)
	exec(`INSERT INTO assessment_answers(attempt_id,assessment_id,assessment_version,question_id,question_version,selected_option_index,is_correct,scored_at)
	 SELECT id,assessment_id,assessment_version,$1,1,0,true,clock_timestamp() FROM assessment_attempts WHERE submission_key='prior-learner-result'`, id(20))
	exec(`INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed)
	 SELECT id,assessment_id,assessment_version,student_id,100,1,1,0,0,true FROM assessment_attempts WHERE submission_key='prior-learner-result'`)
	exec(`INSERT INTO assessment_public_answers(public_attempt_id,assessment_id,assessment_version,question_id,question_version,selected_option_index,is_correct)
	 SELECT id,assessment_id,assessment_version,$1,1,0,true FROM assessment_public_attempts WHERE submission_key='prior-public-result'`, id(20))
	exec(`INSERT INTO assessment_public_results(public_attempt_id,assessment_id,assessment_version,score,total_questions,correct_answers,wrong_answers,unanswered,passed)
	 SELECT id,assessment_id,assessment_version,100,1,1,0,0,true FROM assessment_public_attempts WHERE submission_key='prior-public-result'`)
	pin := func(assessment string, version int) int {
		t.Helper()
		var p int
		if e := db.QueryRow(ctx, `SELECT question_version FROM assessment_version_questions WHERE assessment_id=$1 AND assessment_version=$2`, assessment, version).Scan(&p); e != nil {
			t.Fatal(e)
		}
		return p
	}
	repo := New(db, operationspg.NewAuditWriter())
	for _, n := range []int{48, 49, 51, 52, 53} {
		if _, e := repo.GetPublishedAccessContext(ctx, id(n)); e == nil {
			t.Fatalf("fixture %d unexpectedly learner-visible", n)
		}
	}
	editor, err := repo.Create(ctx, id(40), assessment.Write{Code: "AUTHOR-EXACT", OwnerType: assessment.OwnerPlatform, IsVisible: true, Version: assessment.Version{Title: "Author exact", PathID: id(1), SubjectID: id(2), Kind: assessment.KindNormal, AccessType: assessment.AccessFree, NormalMode: assessment.ModeExam, MaxAttempts: 3, OptionLayout: "auto", Presentation: []byte("{}")}, Questions: []assessment.QuestionPlacement{{QuestionID: id(21), QuestionVersion: 1, Points: 1}}})
	if err != nil {
		t.Fatal(err)
	}
	if got := pin(editor.ID, 1); got != 1 {
		t.Errorf("editor silently repinned to %d", got)
	}
	// Start writer holds learner+public attempt writes before migration begins.
	start, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer start.Rollback(ctx)
	for _, step := range []struct {
		sql  string
		args []any
	}{
		{`SELECT id FROM assessments WHERE id=$1 FOR SHARE`, []any{id(42)}},
		{`INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,attempt_number,start_key) VALUES($1,1,$2,1,'race-learner')`, []any{id(42), id(40)}},
		{`INSERT INTO assessment_public_attempts(session_id,assessment_id,assessment_version,participant_key_hash,attempt_number,start_key) VALUES($1,$2,1,decode('beef','hex'),1,'race-public')`, []any{id(62), id(44)}},
	} {
		if _, e := start.Exec(ctx, step.sql, step.args...); e != nil {
			t.Fatal(e)
		}
	}
	migrationResult := make(chan error, 1)
	go func() { _, e := db.Exec(ctx, string(body)); migrationResult <- e }()
	waitLocks := func(mode string, want int, early <-chan error) {
		t.Helper()
		until := time.Now().Add(2 * time.Second)
		for {
			var n int
			err := db.QueryRow(ctx, `SELECT count(*) FROM pg_locks WHERE relation IN('assessment_attempts'::regclass,'assessment_public_attempts'::regclass) AND mode=$1 AND NOT granted`, mode).Scan(&n)
			if err != nil {
				t.Fatal(err)
			}
			if n == want {
				return
			}
			select {
			case e := <-early:
				t.Fatalf("escaped migration fence: %v", e)
			default:
			}
			if time.Now().After(until) {
				t.Fatal("expected migration/attempt lock was not observed")
			}
			time.Sleep(10 * time.Millisecond)
		}
	}
	waitLocks("ShareLock", 1, migrationResult)
	if err = start.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err = <-migrationResult; err != nil {
		t.Fatal(err)
	}
	for _, f := range []struct{ n, version, want int }{{30, 1, 2}, {31, 1, 1}, {32, 1, 1}, {33, 1, 1}, {34, 1, 1}, {35, 1, 1}, {36, 1, 1}, {37, 1, 2}, {38, 1, 1}, {39, 1, 1}, {41, 1, 1}, {42, 1, 1}, {43, 1, 2}, {44, 1, 1}, {45, 1, 1}, {46, 1, 1}, {47, 1, 1}, {48, 1, 1}, {49, 1, 1}, {50, 1, 1}, {50, 2, 2}, {51, 1, 1}, {52, 1, 1}, {53, 1, 1}} {
		if got := pin(id(f.n), f.version); got != f.want {
			t.Errorf("assessment %d v%d pin=%d want %d", f.n, f.version, got, f.want)
		}
	}
	// Other direction: actual starts wait behind migration, then return newly
	// committed written revision, not an old cached image.
	exec(`UPDATE assessment_version_questions SET question_version=1 WHERE assessment_id IN($1,$2)`, id(30), id(43))
	conn, err := db.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	defer conn.Exec(context.Background(), "ROLLBACK")
	if _, err = conn.Exec(ctx, strings.TrimSuffix(strings.TrimSpace(string(body)), "COMMIT;")); err != nil {
		t.Fatal(err)
	}
	startResult := make(chan error, 2)
	go func() {
		got, e := repo.Start(ctx, id(40), id(30), "post-refresh-learner")
		if e == nil && (len(got.Questions) != 1 || got.Questions[0].Version != 2 || got.Questions[0].OptionsEmbeddedInImage) {
			e = fmt.Errorf("unexpected learner payload")
		}
		startResult <- e
	}()
	go func() {
		got, e := repo.StartPublic(ctx, "new-public", "synthetic-participant", "post-refresh-public")
		if e == nil && (len(got.Questions) != 1 || got.Questions[0].Version != 2 || got.Questions[0].OptionsEmbeddedInImage) {
			e = fmt.Errorf("unexpected public payload")
		}
		startResult <- e
	}()
	waitLocks("RowExclusiveLock", 2, startResult)
	if _, err = conn.Exec(ctx, "COMMIT"); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if e := <-startResult; e != nil {
			t.Fatal(e)
		}
	}
	exec(string(down))
	exec(string(body))
	if pin(id(30), 1) != 2 || pin(id(43), 1) != 2 || pin(id(42), 1) != 1 || pin(id(44), 1) != 1 {
		t.Fatal("rollback/reapply changed attempt contract")
	}
	var history bool
	if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_answers aa JOIN assessment_results ar USING(attempt_id) WHERE aa.question_version=1 AND aa.selected_option_index=0 AND aa.is_correct AND ar.score=100 AND ar.correct_answers=1)
	 AND EXISTS(SELECT 1 FROM assessment_public_answers aa JOIN assessment_public_results ar USING(public_attempt_id) WHERE aa.question_version=1 AND aa.selected_option_index=0 AND aa.is_correct AND ar.score=100 AND ar.correct_answers=1)`).Scan(&history); err != nil || !history {
		t.Fatalf("historical scoring changed: %v", err)
	}
	var figure string
	if err = db.QueryRow(ctx, `SELECT image_asset_id::text FROM question_versions WHERE question_id=$1 AND version=2`, id(20)).Scan(&figure); err != nil || figure != id(11) {
		t.Fatalf("redrawn figure changed: %v", err)
	}
}
