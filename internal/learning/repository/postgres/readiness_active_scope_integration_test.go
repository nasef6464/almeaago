package postgres

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// Readiness numerator and denominator must describe the same current active
// skill universe. Deactivating a mastered skill removes it from both sides of
// the current decision without deleting or rewriting its progress history.
func TestReadinessUsesCurrentActiveSkillsPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	suffix := fmt.Sprintf("%d", time.Now().UnixNano())
	var student, path, otherPath, subject, otherSubject, foreignSubject string
	var skillA, skillB, skillC, skillD string
	insertID := func(dest *string, sql string, args ...any) {
		t.Helper()
		if err := db.QueryRow(ctx, sql, args...).Scan(dest); err != nil {
			t.Fatal(err)
		}
	}
	insertID(&student, `INSERT INTO users(email,name,password_hash) VALUES ($1,'Readiness student','fixture') RETURNING id::text`,
		"readiness-active-"+suffix+"@example.invalid")
	insertID(&path, `INSERT INTO paths(code,name) VALUES ($1,'Readiness path') RETURNING id::text`, "readiness-path-"+suffix)
	insertID(&otherPath, `INSERT INTO paths(code,name) VALUES ($1,'Readiness other path') RETURNING id::text`, "readiness-other-path-"+suffix)
	defer func() {
		_, _ = db.Exec(context.Background(), `DELETE FROM skill_progress WHERE student_id=$1::uuid`, student)
		_, _ = db.Exec(context.Background(), `DELETE FROM users WHERE id=$1::uuid`, student)
		_, _ = db.Exec(context.Background(), `DELETE FROM paths WHERE id IN ($1::uuid,$2::uuid)`, path, otherPath)
	}()
	insertID(&subject, `INSERT INTO subjects(path_id,code,name) VALUES ($1,$2,'Subject') RETURNING id::text`, path, "subject-"+suffix)
	insertID(&otherSubject, `INSERT INTO subjects(path_id,code,name) VALUES ($1,$2,'Other subject') RETURNING id::text`, path, "other-subject-"+suffix)
	insertID(&foreignSubject, `INSERT INTO subjects(path_id,code,name) VALUES ($1,$2,'Foreign subject') RETURNING id::text`, otherPath, "foreign-subject-"+suffix)
	insertID(&skillA, `INSERT INTO skills(subject_id,code,name,kind) VALUES ($1,'a','Skill A','main') RETURNING id::text`, subject)
	insertID(&skillB, `INSERT INTO skills(subject_id,code,name,kind) VALUES ($1,'b','Skill B','main') RETURNING id::text`, subject)
	insertID(&skillC, `INSERT INTO skills(subject_id,code,name,kind) VALUES ($1,'c','Skill C','main') RETURNING id::text`, otherSubject)
	insertID(&skillD, `INSERT INTO skills(subject_id,code,name,kind) VALUES ($1,'d','Skill D','main') RETURNING id::text`, foreignSubject)
	_ = skillB
	_ = skillC
	_ = skillD

	at := time.Now().UTC().Truncate(time.Microsecond)
	if _, err := db.Exec(ctx, `
		INSERT INTO skill_progress(student_id,path_id,subject_id,skill_id,mastery,status,attempts,evidence_count,last_evidence_at,recommended_action)
		VALUES ($1,$2,$3,$4,100,'mastered',5,5,$5,'advance')`, student, path, subject, skillA, at); err != nil {
		t.Fatal(err)
	}

	type history struct {
		mastery  float64
		status   string
		attempts int
		evidence int
		last     time.Time
		updated  time.Time
	}
	readHistory := func() history {
		t.Helper()
		var out history
		if err := db.QueryRow(ctx, `
			SELECT mastery::float8,status,attempts,evidence_count,last_evidence_at,updated_at
			FROM skill_progress
			WHERE student_id=$1::uuid AND path_id=$2::uuid AND subject_id=$3::uuid AND skill_id=$4::uuid`,
			student, path, subject, skillA).Scan(&out.mastery, &out.status, &out.attempts, &out.evidence, &out.last, &out.updated); err != nil {
			t.Fatal(err)
		}
		return out
	}
	before := readHistory()

	service := application.NewService(New(db), nil)
	actor := identity.User{ID: student, Roles: []identity.Role{identity.RoleStudent}}
	readiness := func(pathID, subjectID string) learning.MasteryReadiness {
		t.Helper()
		out, err := service.Readiness(ctx, actor, pathID, subjectID)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	assert := func(label string, got learning.MasteryReadiness, total, reliable, evidence int, coverage float64, status string) {
		t.Helper()
		if got.TotalSkills != total || got.ReliableSkills != reliable || got.TotalEvidence != evidence ||
			got.Coverage != coverage || got.Status != status {
			t.Fatalf("%s: got %+v, want total=%d reliable=%d evidence=%d coverage=%v status=%s",
				label, got, total, reliable, evidence, coverage, status)
		}
	}

	assert("subject before deactivation", readiness(path, subject), 2, 1, 5, 0.5, "ready_for_recheck")
	assert("path before deactivation", readiness(path, ""), 3, 1, 5, 1.0/3.0, "ready_for_recheck")
	assert("other subject", readiness(path, otherSubject), 1, 0, 0, 0, "needs_measurement")
	assert("other path", readiness(otherPath, ""), 1, 0, 0, 0, "needs_measurement")

	if _, err := db.Exec(ctx, `UPDATE skills SET status='inactive' WHERE id=$1::uuid`, skillA); err != nil {
		t.Fatal(err)
	}
	// B is the only current active skill in this subject and has no evidence:
	// mastered-but-inactive A must not make this 1/1 or ready to advance.
	assert("subject after deactivation", readiness(path, subject), 1, 0, 0, 0, "needs_measurement")
	assert("path after deactivation", readiness(path, ""), 2, 0, 0, 0, "needs_measurement")
	if after := readHistory(); after != before {
		t.Fatalf("deactivation rewrote progress history: before=%+v after=%+v", before, after)
	}

	if _, err := db.Exec(ctx, `UPDATE skills SET status='active' WHERE id=$1::uuid`, skillA); err != nil {
		t.Fatal(err)
	}
	assert("subject after one reactivation", readiness(path, subject), 2, 1, 5, 0.5, "ready_for_recheck")
	var progressRows int
	if err := db.QueryRow(ctx, `SELECT count(*)::int FROM skill_progress WHERE student_id=$1::uuid AND skill_id=$2::uuid`, student, skillA).Scan(&progressRows); err != nil {
		t.Fatal(err)
	}
	if progressRows != 1 {
		t.Fatalf("reactivation duplicated progress history: rows=%d", progressRows)
	}
	if after := readHistory(); after != before {
		t.Fatalf("reactivation rewrote progress history: before=%+v after=%+v", before, after)
	}
}
