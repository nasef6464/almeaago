package postgres

import (
	"errors"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func TestParentSchoolSupportPostgres(t *testing.T) {
	f := newEvidenceFixture(t)
	for _, table := range []string{"school_interventions", "schools", "classes", "users", "user_roles",
		"skills", "study_plans", "school_memberships", "class_memberships", "parent_student_relationships"} {
		if _, err := f.db.Exec(f.ctx, "CREATE TABLE "+table+" AS SELECT * FROM public."+table+" WITH NO DATA"); err != nil {
			t.Fatal(err)
		}
	}
	exec := func(sql string) {
		t.Helper()
		if _, err := f.db.Exec(f.ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	const parent = "10000000-0000-0000-0000-000000000001"
	const student = "10000000-0000-0000-0000-000000000002"
	exec(`
		INSERT INTO users(id,status) VALUES ('10000000-0000-0000-0000-000000000001','active'),
			('10000000-0000-0000-0000-000000000002','active');
		INSERT INTO user_roles(user_id,role) VALUES ('10000000-0000-0000-0000-000000000001','parent'),
			('10000000-0000-0000-0000-000000000002','student');
		INSERT INTO schools(id,name,status) VALUES ('10000000-0000-0000-0000-000000000003','المدرسة الأولى','active'),
			('10000000-0000-0000-0000-000000000004','المدرسة الثانية','active');
		INSERT INTO classes(id,school_id,status)
			VALUES ('10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000003','active');
		INSERT INTO school_memberships(school_id,user_id,role,status)
			VALUES ('10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','student','active');
		INSERT INTO class_memberships(class_id,user_id,status)
			VALUES ('10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000002','active');
		INSERT INTO parent_student_relationships(parent_user_id,student_user_id,school_id,status)
			VALUES ('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002',NULL,'active'),
			       ('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','active'),
			       ('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','pending');
		INSERT INTO skills(id,subject_id,name) VALUES ('10000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000007','مساحة المثلث');
		INSERT INTO study_plans(id,student_id,path_id)
			VALUES ('10000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006');
		INSERT INTO school_interventions(id,student_id,school_id,class_id,path_id,subject_id,skill_id,study_plan_id,status,activated_at)
			SELECT uuidv7(),'10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003',
			       '10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000006',
			       '10000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000009',
			       '10000000-0000-0000-0000-000000000010',fixture.status,now()-fixture.age
			FROM (VALUES ('completed',interval '1 day'),('active',interval '3 days'),
			             ('cancelled',interval '1 hour'),('draft',NULL::interval),('active',NULL::interval)) fixture(status,age);
	`)
	expect := func(status string) {
		t.Helper()
		rows, err := f.repo.ParentSchoolSupportSummaries(f.ctx, parent, []string{student})
		summary, visible := rows[student]
		if err != nil || visible != (status != "") || string(summary.Status) != status {
			t.Fatalf("summary = %+v; visible=%t; want %q, error = %v", summary, visible, status, err)
		}
		if visible && (summary.SkillName != "مساحة المثلث" || summary.SchoolName != "المدرسة الأولى" || summary.AssignedAt.IsZero()) {
			t.Fatalf("unexpected projected school or skill: %+v", summary)
		}
	}
	expect("")
	exec("UPDATE parent_student_relationships SET status='active' WHERE status='pending'")
	expect("completed")
	exec(`
		INSERT INTO user_roles(user_id,role) VALUES ('10000000-0000-0000-0000-000000000001','admin');
		UPDATE school_interventions SET updated_at=now(),created_at=activated_at,minimum_evidence=4,
		    action_type='study_plan',assigned_by='10000000-0000-0000-0000-000000000001',
		    baseline_evidence_count=0,baseline_correct=0
		    WHERE status='active' AND activated_at IS NOT NULL;
	`)
	var id string
	var revision time.Time
	if err := f.db.QueryRow(f.ctx, "SELECT id::text,updated_at FROM school_interventions WHERE status='active' AND activated_at IS NOT NULL").
		Scan(&id, &revision); err != nil {
		t.Fatal(err)
	}
	manager := identity.User{ID: parent, Roles: []identity.Role{identity.RoleAdmin}}
	if _, err := f.repo.CloseApprovedSchoolIntervention(f.ctx, manager, id, revision); !errors.Is(err, learning.ErrConflict) {
		t.Fatalf("empty comparison closed: %v", err)
	}
	exec(`
		UPDATE school_interventions SET study_plan_id='10000000-0000-0000-0000-000000000010',
			baseline_evidence_count=4,baseline_correct=3,baseline_accuracy=75,
			outcome_evidence_count=4,outcome_correct=2,outcome_accuracy=50,outcome_measured_at=now()
		WHERE status='active' AND activated_at IS NOT NULL
	`)
	closed, err := f.repo.CloseApprovedSchoolIntervention(f.ctx, manager, id, revision)
	if err != nil || closed.Status != learning.InterventionCompleted || closed.StudyPlanID == "" ||
		closed.SchoolComparison == nil || closed.SchoolComparison.Delta == nil || *closed.SchoolComparison.Delta != -25 {
		t.Fatalf("closed = %+v, error = %v", closed, err)
	}
	if _, err := f.repo.MeasureApprovedSchoolIntervention(f.ctx, manager, id, closed.UpdatedAt); !errors.Is(err, learning.ErrConflict) {
		t.Fatalf("closed comparison was editable: %v", err)
	}
	expect("completed")
	exec("UPDATE parent_student_relationships SET status='revoked' WHERE school_id='10000000-0000-0000-0000-000000000003'")
	expect("")
	exec("UPDATE parent_student_relationships SET status='active' WHERE status='revoked'")
	exec("UPDATE users SET status='inactive' WHERE id='10000000-0000-0000-0000-000000000001'")
	expect("")
	exec("UPDATE users SET status='active'")
	exec("UPDATE class_memberships SET status='inactive'")
	expect("")
}
