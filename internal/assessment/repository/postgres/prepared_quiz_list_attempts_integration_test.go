package postgres

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// TestPreparedQuizListReportsAttemptBudget pins the learner card contract to
// the direct-start guard: the list must carry the same attempt budget
// startDirect enforces, so an exhausted prepared quiz is never offered as
// startable, and a live attempt is reported so the learner can resume it
// instead of hitting the 409 behind the generic Arabic error line.
func TestPreparedQuizListReportsAttemptBudget(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable local PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := fmt.Sprintf("prepared_budget_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer admin.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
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
	assessmentID := "00000000-0000-0000-0000-000000000003"
	student := "00000000-0000-0000-0000-000000000002"
	actor := "00000000-0000-0000-0000-000000000001"
	if _, err = db.Exec(ctx, `CREATE FUNCTION uuidv7() RETURNS uuid LANGUAGE SQL VOLATILE AS 'SELECT gen_random_uuid()';
CREATE TABLE users(id uuid PRIMARY KEY,name text NOT NULL DEFAULT '',email text NOT NULL DEFAULT '');
CREATE TABLE assessments(id uuid PRIMARY KEY,current_version int NOT NULL,published_version int,workflow_status text NOT NULL DEFAULT 'approved',is_published boolean NOT NULL DEFAULT true,is_visible boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE paths(id uuid PRIMARY KEY,parent_path_id uuid,status text NOT NULL DEFAULT 'active',presentation jsonb NOT NULL DEFAULT '{}'::jsonb);
CREATE TABLE levels(id uuid PRIMARY KEY,path_id uuid,status text NOT NULL DEFAULT 'active',presentation jsonb NOT NULL DEFAULT '{}'::jsonb);
CREATE TABLE subjects(id uuid PRIMARY KEY,name text NOT NULL,path_id uuid,level_id uuid,status text NOT NULL DEFAULT 'active',presentation jsonb NOT NULL DEFAULT '{}'::jsonb);
CREATE TABLE assessment_versions(assessment_id uuid NOT NULL,version int NOT NULL,assessment_kind text NOT NULL,title text NOT NULL,version_status text NOT NULL,subject_id uuid,path_id uuid,max_attempts int NOT NULL DEFAULT 1,time_limit_seconds int,access_type text NOT NULL DEFAULT 'free', PRIMARY KEY(assessment_id,version));
CREATE TABLE assessment_version_questions(assessment_id uuid NOT NULL,assessment_version int NOT NULL,question_id uuid NOT NULL,question_version int NOT NULL);
CREATE TABLE question_versions(question_id uuid NOT NULL,version int NOT NULL,PRIMARY KEY(question_id,version));
CREATE TABLE assessment_attempts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),assessment_id uuid,assessment_version int,student_id uuid,source text,assignment_id uuid,session_id uuid,placement_id uuid,attempt_number int NOT NULL DEFAULT 1,start_key text UNIQUE,status text NOT NULL DEFAULT 'in_progress',started_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz);
CREATE TABLE assessment_public_attempts(id integer GENERATED ALWAYS AS IDENTITY,assessment_id uuid,assessment_version int);
INSERT INTO users(id,name,email) VALUES ('00000000-0000-0000-0000-000000000001','admin','admin@example.invalid'),('00000000-0000-0000-0000-000000000002','student','student@example.invalid');
INSERT INTO assessments(id,current_version,published_version) VALUES ('`+assessmentID+`',1,1);
INSERT INTO paths(id) VALUES ('00000000-0000-0000-0000-000000000007');
INSERT INTO subjects(id,name,path_id) VALUES ('00000000-0000-0000-0000-000000000006','فيزياء','00000000-0000-0000-0000-000000000007');
INSERT INTO assessment_versions(assessment_id,version,assessment_kind,title,version_status,subject_id,path_id,max_attempts) VALUES ('`+assessmentID+`',1,'normal','اختبار','published','00000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000007',2);
INSERT INTO question_versions VALUES ('00000000-0000-0000-0000-000000000005',1);
INSERT INTO assessment_version_questions VALUES ('`+assessmentID+`',1,'00000000-0000-0000-0000-000000000005',1);`); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"000058_prepared_quiz_staging.up.sql", "000060_prepared_quiz_start_guards.up.sql"} {
		migration, err := os.ReadFile("../../../../migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(migration)); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
	}
	repo := New(db, preparedAudit{})
	if err = repo.StagePreparedQuiz(ctx, actor, assessmentID, assessment.PreparedQuizStage{Mode: "saher", AudienceType: "targeted", UserIDs: []string{student}}); err != nil {
		t.Fatal(err)
	}
	// The 055 distribution guard keeps activation blocked until transactional
	// start guards exist; this isolated schema carries them (000060).
	if _, err = db.Exec(ctx, `ALTER TABLE prepared_quiz_distributions DROP CONSTRAINT prepared_quiz_distributions_enabled_check; UPDATE prepared_quiz_distributions SET enabled=true`); err != nil {
		t.Fatal(err)
	}
	card := func() assessment.PreparedQuizCard {
		t.Helper()
		cards, err := repo.ListPreparedQuizzes(ctx, student)
		if err != nil || len(cards) != 1 {
			t.Fatalf("cards: %+v %v", cards, err)
		}
		return cards[0]
	}
	fresh := card()
	if fresh.MaxAttempts != 2 || fresh.AttemptCount != 0 || !fresh.CanStart || fresh.InProgressAttemptID != "" {
		t.Fatalf("fresh card: %+v", fresh)
	}
	var liveID string
	if err = db.QueryRow(ctx, `INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,source,started_at) VALUES($1::uuid,1,$2::uuid,'direct',now()-interval '3 minutes') RETURNING id::text`, assessmentID, student).Scan(&liveID); err != nil {
		t.Fatal(err)
	}
	live := card()
	if live.AttemptCount != 1 || !live.CanStart || live.InProgressAttemptID != liveID {
		t.Fatalf("live card: %+v", live)
	}
	if _, err = db.Exec(ctx, `UPDATE assessment_attempts SET status='submitted' WHERE id=$1::uuid`, liveID); err != nil {
		t.Fatal(err)
	}
	submitted := card()
	if submitted.AttemptCount != 1 || !submitted.CanStart || submitted.InProgressAttemptID != "" {
		t.Fatalf("submitted card: %+v", submitted)
	}
	// Rows owned by an assignment, live session or placement are not part of
	// the direct budget; the guard counts direct rows only.
	if _, err = db.Exec(ctx, `INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,source,assignment_id,started_at) VALUES($1::uuid,1,$2::uuid,'assignment',gen_random_uuid(),now()-interval '2 minutes')`, assessmentID, student); err != nil {
		t.Fatal(err)
	}
	if scoped := card(); scoped.AttemptCount != 1 || scoped.InProgressAttemptID != "" {
		t.Fatalf("scoped attempt counted: %+v", scoped)
	}
	// A timed-out in_progress row still consumes a budget slot but is not a
	// resumable attempt.
	if _, err = db.Exec(ctx, `INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,source,started_at,expires_at) VALUES($1::uuid,1,$2::uuid,'direct',now()-interval '2 hours',now()-interval '1 hour')`, assessmentID, student); err != nil {
		t.Fatal(err)
	}
	if expired := card(); expired.AttemptCount != 2 || expired.CanStart || expired.InProgressAttemptID != "" {
		t.Fatalf("expired card: %+v", expired)
	}
	// Exhausted but resumable: the budget is spent, yet the live attempt must
	// still be reachable from the card.
	var resumable string
	if err = db.QueryRow(ctx, `INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,source,started_at) VALUES($1::uuid,1,$2::uuid,'direct',now()) RETURNING id::text`, assessmentID, student).Scan(&resumable); err != nil {
		t.Fatal(err)
	}
	if spent := card(); spent.AttemptCount != 3 || spent.CanStart || spent.InProgressAttemptID != resumable {
		t.Fatalf("exhausted card: %+v", spent)
	}
	// Real HTTP layer over the same repository: the learner card carries the
	// budget, and the start route answers the budget 409 with its own code so
	// the page can tell exhaustion apart from a stale start key.
	studentUser := identity.User{ID: student, Roles: []identity.Role{identity.RoleStudent}}
	handler := assessmenthttp.New(assessmentapp.NewService(repo), selfQuizTestAuth{user: studentUser}, assessmentapp.NewAttemptService(repo))
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/prepared-available", nil))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"attemptCount":3`) || !strings.Contains(w.Body.String(), `"maxAttempts":2`) || !strings.Contains(w.Body.String(), `"canStart":false`) || !strings.Contains(w.Body.String(), resumable) {
		t.Fatalf("prepared list over HTTP: %d %s", w.Code, w.Body.String())
	}
	// Publishing a new immutable revision resets only the current budget.
	// The student's still-live direct attempt on the old revision is resumable.
	if _, err = db.Exec(ctx, `INSERT INTO assessment_versions(assessment_id,version,assessment_kind,title,version_status,subject_id,path_id,max_attempts) SELECT assessment_id,2,assessment_kind,title,version_status,subject_id,path_id,max_attempts FROM assessment_versions WHERE assessment_id=$1::uuid AND version=1`, assessmentID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE assessments SET current_version=2,published_version=2; INSERT INTO assessment_version_questions SELECT assessment_id,2,question_id,question_version FROM assessment_version_questions WHERE assessment_version=1`); err != nil {
		t.Fatal(err)
	}
	if revised := card(); revised.AttemptCount != 0 || !revised.CanStart || revised.InProgressAttemptID != resumable {
		t.Fatalf("old live revision is no longer resumable: %+v", revised)
	}

}
