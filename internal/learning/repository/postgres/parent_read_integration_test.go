package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestParentStudentLearningSnapshotsEvidenceFilterPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const (
		studentA  = "32000000-0000-4000-8000-000000000001"
		studentB  = "32000000-0000-4000-8000-000000000002"
		studentC  = "32000000-0000-4000-8000-000000000003"
		pathID    = "32000000-0000-4000-8000-000000000011"
		subjectID = "32000000-0000-4000-8000-000000000012"
		skill1    = "32000000-0000-4000-8000-000000000021"
		skill2    = "32000000-0000-4000-8000-000000000022"
	)
	_, err = db.Exec(ctx, `
		CREATE TEMP TABLE skills(id uuid PRIMARY KEY, name text NOT NULL, status text NOT NULL);
		CREATE TEMP TABLE skill_progress(
			student_id uuid NOT NULL, path_id uuid NOT NULL, subject_id uuid NOT NULL, skill_id uuid NOT NULL,
			mastery numeric NOT NULL, status text NOT NULL, attempts integer NOT NULL, evidence_count integer NOT NULL,
			recommended_action text NOT NULL, last_evidence_at timestamptz, created_at timestamptz NOT NULL
		);
		INSERT INTO skills VALUES ('`+skill1+`','الجبر','active'), ('`+skill2+`','الكسور','active');
		INSERT INTO skill_progress VALUES
			('`+studentA+`','`+pathID+`','`+subjectID+`','`+skill1+`',40,'weak',0,0,'مراجعة بدون دليل',now(),now()),
			('`+studentA+`','`+pathID+`','`+subjectID+`','`+skill2+`',60,'weak',2,2,'حل تدريبات الكسور',now(),now()),
			('`+studentB+`','`+pathID+`','`+subjectID+`','`+skill1+`',30,'weak',1,1,'مراجعة الجبر',now(),now()),
			('`+studentC+`','`+pathID+`','`+subjectID+`','`+skill1+`',50,'weak',0,0,'عنصر مؤقت بلا دليل',now(),now());
	`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db)
	out, err := repo.ParentStudentLearningSnapshots(ctx, []string{studentA, studentB, studentC}, 5)
	if err != nil {
		t.Fatal(err)
	}
	if len(out) != 3 {
		t.Fatalf("snapshots = %d, want 3", len(out))
	}
	a := out[studentA]
	if !a.HasLearningEvidence || len(a.WeakSkills) != 1 || a.WeakSkills[0].SkillID != skill2 {
		t.Fatalf("studentA should have evidence and only the evidenced weak skill: %#v", a)
	}
	b := out[studentB]
	if !b.HasLearningEvidence || len(b.WeakSkills) != 1 || b.WeakSkills[0].SkillID != skill1 {
		t.Fatalf("studentB should have evidence and its weak skill: %#v", b)
	}
	c := out[studentC]
	if c.HasLearningEvidence || len(c.WeakSkills) != 0 {
		t.Fatalf("studentC only has a zero-evidence placeholder and must not be reported as evidenced: %#v", c)
	}
}
