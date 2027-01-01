package postgres

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

// Staff labels come from the bounded intervention list, never from an
// unrelated roster page. Only current active membership can contribute a name.
func TestInterventionStaffNamesPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated DATABASE_URL required")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() {
		t.Fatal("isolated loopback database required")
	}
	cfg.MaxConns = 1
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, e := db.Exec(ctx, q, args...); e != nil {
			t.Fatal(e)
		}
	}
	exec(`
 CREATE TEMP TABLE users(id uuid PRIMARY KEY,name text,status text);
 CREATE TEMP TABLE schools(id uuid PRIMARY KEY,status text);
 CREATE TEMP TABLE classes(id uuid PRIMARY KEY,school_id uuid,status text);
 CREATE TEMP TABLE school_memberships(school_id uuid,user_id uuid,role text,status text);
 CREATE TEMP TABLE class_memberships(class_id uuid,user_id uuid,status text);
 CREATE TEMP TABLE skills(id uuid,subject_id uuid,name text);
 CREATE TEMP TABLE school_interventions(
 id uuid PRIMARY KEY,school_id uuid,class_id uuid,student_id uuid,path_id uuid,subject_id uuid,skill_id uuid,
 action_type text DEFAULT 'study_plan',study_plan_id uuid,status text DEFAULT 'active',assigned_by uuid,follow_up_at timestamptz,
 remediation_threshold numeric DEFAULT 65,minimum_evidence int DEFAULT 3,baseline_evidence_count int DEFAULT 0,
 baseline_correct int DEFAULT 0,baseline_accuracy numeric,outcome_evidence_count int,outcome_correct int,outcome_accuracy numeric,
 outcome_measured_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now()
 );`)
	id := func(n int) string { return fmt.Sprintf("ba000000-0000-4000-8000-%012d", n) }
	school, other, class, otherClass, path, subject, skill, actor := id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8)
	exec(`INSERT INTO schools VALUES($1,'active'),($2,'active')`, school, other)
	exec(`INSERT INTO classes VALUES($1,$2,'active'),($3,$4,'active')`, class, school, otherClass, other)
	exec(`INSERT INTO skills VALUES($1,$2,'الكسر')`, skill, subject)
	exec(`INSERT INTO users SELECT ('ba000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'طالب '||n,'active' FROM generate_series(100,152) n`)
	exec(`INSERT INTO school_memberships SELECT $1::uuid,id,'student','active' FROM users`, school)
	exec(`INSERT INTO class_memberships SELECT $1::uuid,id,'active' FROM users`, class)
	exec(`INSERT INTO school_interventions(id,school_id,class_id,student_id,path_id,subject_id,skill_id,study_plan_id,assigned_by,created_at)
 SELECT ('bb000000-0000-4000-8000-'||substr(id::text,25))::uuid,$1::uuid,$2::uuid,id,$3::uuid,$4::uuid,$5::uuid,id,$6::uuid,
 now()+make_interval(secs=>right(id::text,3)::int)
 FROM users`, school, class, path, subject, skill, actor)
	// One foreign intervention must not appear in the selected school/class.
	exec(`UPDATE school_interventions SET school_id=$1,class_id=$2 WHERE student_id=$3`, other, otherClass, id(152))
	// An archived intervention may remain in the list, but its no-longer-seated
	// student identity must not be reintroduced by any unrelated roster.
	exec(`UPDATE class_memberships SET status='inactive' WHERE user_id=$1`, id(151))
	exec(`UPDATE school_memberships SET status='inactive' WHERE user_id=$1`, id(150))
	repo := New(db)
	seen := map[string]bool{}
	named121, hidden150, hidden151 := false, false, false
	for page := 1; page <= 3; page++ {
		out, err := repo.ListSchoolInterventions(ctx, school, class, learning.InterventionActive, page, 20, true)
		if err != nil {
			t.Fatal(err)
		}
		if out.HasMore != (page < 3) {
			t.Fatalf("page %d hasMore=%t", page, out.HasMore)
		}
		for _, row := range out.Items {
			if seen[row.ID] || row.SchoolID != school || row.ClassID != class || row.StudentID == id(152) {
				t.Fatalf("wrong scope/page %+v", row)
			}
			seen[row.ID] = true
			switch row.StudentID {
			case id(121):
				named121 = row.StudentName == "طالب 121"
			case id(150):
				hidden150 = row.StudentName == ""
			case id(151):
				hidden151 = row.StudentName == ""
			default:
				if row.StudentName == "" {
					t.Fatalf("missing active name %s", row.StudentID)
				}
			}
		}
	}
	if len(seen) != 52 || !named121 || !hidden150 || !hidden151 {
		t.Fatalf("scope count %d active=%t hidden=%t/%t", len(seen), named121, hidden150, hidden151)
	}
	mine, err := repo.ListStudentInterventions(ctx, id(121), learning.InterventionActive, 1, 20)
	if err != nil || len(mine.Items) != 1 || mine.Items[0].StudentName != "" {
		t.Fatalf("unexpected learner projection %+v %v", mine, err)
	}
	anonymous, err := repo.ListSchoolInterventions(ctx, school, class, learning.InterventionActive, 1, 20, false)
	if err != nil || len(anonymous.Items) != 20 {
		t.Fatal("ID-only staff list unavailable")
	}
	for _, item := range anonymous.Items {
		if item.StudentName != "" {
			t.Fatal("name present in ID-only list")
		}
	}
	empty, err := repo.ListSchoolInterventions(ctx, school, otherClass, learning.InterventionActive, 1, 20, true)
	if err != nil || empty.Items == nil || len(empty.Items) != 0 {
		t.Fatalf("empty page must be []: %v %+v", err, empty)
	}
	detail, err := repo.GetSchoolIntervention(ctx, mine.Items[0].ID)
	if err != nil || detail.StudentName != "" {
		t.Fatalf("unexpected detail projection %+v %v", detail, err)
	}
	// Verify measurement against actual persisted synthetic evidence. The fixture
	// contains a single-answer baseline, an adequate baseline, and future rows
	// that must not influence either observed window.
	exec(`CREATE TEMP TABLE mastery_evidence(id uuid PRIMARY KEY,student_id uuid,path_id uuid,subject_id uuid,answered boolean,is_correct boolean,occurred_at timestamptz);
 CREATE TEMP TABLE mastery_evidence_skills(evidence_id uuid,skill_id uuid,PRIMARY KEY(evidence_id,skill_id))`)
	svc := learningapp.NewInterventionService(repo, orgpg.New(db, nil), nil, nil)
	for _, tc := range []struct {
		student, base, correct int
		accuracy               float64
		confident              bool
	}{{119, 1, 0, 0, false}, {120, 4, 1, 25, true}} {
		learner := id(tc.student)
		exec(`UPDATE school_interventions SET created_at=now()-interval '1 day',baseline_evidence_count=$2,baseline_correct=$3,baseline_accuracy=$4 WHERE student_id=$1`, learner, tc.base, tc.correct, tc.accuracy)
		var rowID string
		if err := db.QueryRow(ctx, `SELECT id::text FROM school_interventions WHERE student_id=$1`, learner).Scan(&rowID); err != nil {
			t.Fatal(err)
		}
		for j := 0; j < 6; j++ {
			evidenceID := id(tc.student*10 + j)
			occurred := "now()-interval '1 hour'"
			if j == 4 {
				occurred = "now()+interval '1 day'"
			}
			exec(`INSERT INTO mastery_evidence VALUES($1,$2,$3,$4,$5,$6,`+occurred+`)`, evidenceID, learner, path, subject, j != 5, j < 3)
			exec(`INSERT INTO mastery_evidence_skills VALUES($1,$2)`, evidenceID, skill)
		}
		target, err := repo.GetSchoolIntervention(ctx, rowID)
		if err != nil {
			t.Fatal(err)
		}
		result, err := svc.Measure(ctx, identity.User{ID: actor, Roles: []identity.Role{identity.RoleAdmin}}, rowID, target.UpdatedAt)
		if err != nil {
			t.Fatal(err)
		}
		saved, err := repo.GetSchoolIntervention(ctx, rowID)
		if err != nil || saved.Outcome == nil || saved.Outcome.EvidenceCount != 4 || saved.Outcome.Correct != 3 || saved.Outcome.Accuracy == nil || *saved.Outcome.Accuracy != 75 {
			t.Fatalf("stored measurement must exclude future and unanswered evidence: %+v; %v", saved.Outcome, err)
		}
		if tc.confident {
			if result.Confidence != "measured" || result.Delta == nil || *result.Delta != 50 || result.ThresholdMet == nil || !*result.ThresholdMet {
				t.Fatalf("adequate windows %+v", result)
			}
		} else if result.Confidence != "insufficient" || result.Delta != nil || result.ThresholdMet != nil {
			t.Fatalf("insufficient baseline %+v", result)
		}
	}

	exec(`UPDATE class_memberships SET status='inactive' WHERE user_id=$1`, id(121))
	if _, err := repo.MeasureSchoolIntervention(ctx, actor, detail.ID, detail.UpdatedAt, learning.InterventionEvidence{EvidenceCount: 3}); !errors.Is(err, learning.ErrConflict) {
		t.Fatalf("final write accepted departed student: %v", err)
	}
	kept, err := repo.GetSchoolIntervention(ctx, detail.ID)
	if err != nil || kept.Outcome != nil {
		t.Fatalf("historical outcome changed: %+v %v", kept, err)
	}

}
