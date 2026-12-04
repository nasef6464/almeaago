package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func TestScopedLearningEvidencePostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable migrated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	config.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	// Copy actual migrated columns into session-local fixtures.
	for _, table := range []string{
		"users", "user_roles", "schools", "classes", "teaching_assignments", "class_memberships",
		"school_memberships", "school_membership_permissions", "school_contracts", "school_contract_modules",
		"school_supervisor_scopes", "assessments", "mastery_evidence", "mastery_evidence_skills", "skills",
		"subjects", "paths", "assessment_attempts", "assessment_assignments", "assessment_results",
		"assessment_versions", "assessment_assignment_users", "assessment_assignment_classes",
	} {
		if _, err := db.Exec(ctx, "CREATE TEMP TABLE "+table+" AS SELECT * FROM public."+table+" WITH NO DATA"); err != nil {
			t.Fatal(err)
		}
	}
	_, err = db.Exec(ctx, `
		INSERT INTO users(id,name,email,status) VALUES
			('10000000-0000-0000-0000-000000000001','طالبة أ','a@example.invalid','active'),
			('10000000-0000-0000-0000-000000000002','طالبة ب','b@example.invalid','active');
		INSERT INTO user_roles(user_id,role)
			SELECT id,'student' FROM users;
		INSERT INTO schools(id,status) VALUES
			('10000000-0000-0000-0000-000000000003','active'),('10000000-0000-0000-0000-000000000004','active');
		INSERT INTO paths(id,status) VALUES ('10000000-0000-0000-0000-000000000012','active');
		INSERT INTO subjects(id,path_id,status)
			VALUES('10000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000012','active'),
				('10000000-0000-0000-0000-000000000044','10000000-0000-0000-0000-000000000012','active');
		INSERT INTO classes(id,school_id,status) VALUES
			('10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000003','active'),
			('10000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000004','active');
		INSERT INTO class_memberships(user_id,class_id,status) VALUES
			('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','active'),
			('10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006','active');
		INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES
			(uuidv7(),'10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','student','active'),
			(uuidv7(),'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000002','student','active'),
			(uuidv7(),'10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000007','teacher','active'),
			(uuidv7(),'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000007','teacher','active'),
			(uuidv7(),'10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000008','supervisor','active'),
			('10000000-0000-0000-0000-000000000013','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000009','school_admin','active');
		INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status)
			SELECT school_id,'10000000-0000-0000-0000-000000000007',id,'10000000-0000-0000-0000-000000000010','active' FROM classes;
		INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,status)
			VALUES('10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000008','school','active');
		INSERT INTO school_contracts(id,school_id,status)
			VALUES('10000000-0000-0000-0000-000000000014','10000000-0000-0000-0000-000000000003','active');
		INSERT INTO school_contract_modules(contract_id,module_code,enabled)
			VALUES('10000000-0000-0000-0000-000000000014','SCHOOL_INTELLIGENCE',true);
		INSERT INTO school_membership_permissions(membership_id,permission)
			VALUES('10000000-0000-0000-0000-000000000013','SCHOOL_REPORTS_DETAILED_VIEW');
		INSERT INTO assessments(id,owner_type,owner_school_id) VALUES
			('10000000-0000-0000-0000-000000000015','school','10000000-0000-0000-0000-000000000003'),
			('10000000-0000-0000-0000-000000000016','school','10000000-0000-0000-0000-000000000004'),
			('10000000-0000-0000-0000-000000000017','platform',NULL);
		INSERT INTO assessment_versions(assessment_id,version,version_status,published_at)
			SELECT id,1,'published',now()-interval '1 day' FROM assessments;
		INSERT INTO skills(id,name) VALUES ('10000000-0000-0000-0000-000000000011','الجبر');

		-- Learner A moved within school A after starting the closed assignment.
		INSERT INTO classes(id,school_id,status) VALUES
			('10000000-0000-0000-0000-000000000018','10000000-0000-0000-0000-000000000003','active'),
			('10000000-0000-0000-0000-000000000019','10000000-0000-0000-0000-000000000003','active');
		INSERT INTO class_memberships(user_id,class_id,status,joined_at,left_at) VALUES
			('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000018','inactive',now()-interval '2 days',now()-interval '30 minutes'),
			('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000019','inactive',now()-interval '4 days',now()-interval '3 days');
		UPDATE class_memberships SET joined_at=now()-interval '30 minutes' WHERE status='active';
		UPDATE school_memberships SET created_at=now()-interval '4 days';

		INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,status,targets_entire_school,created_at)
		SELECT ('10000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,
			'10000000-0000-0000-0000-000000000015',1,
			('10000000-0000-0000-0000-'||lpad(school::text,12,'0'))::uuid,
			assignment_status,whole_school,now()-interval '2 hours'
		FROM (VALUES
			(21,3,'active',false), (22,3,'closed',false), (23,3,'active',true),
			(24,4,'active',true), (25,3,'active',false), (26,3,'cancelled',true),
			(27,3,'active',false), (28,3,'active',false)
		) AS fixture(n,school,assignment_status,whole_school);
		INSERT INTO assessment_assignment_users(assignment_id,user_id,created_at) VALUES
			('10000000-0000-0000-0000-000000000021','10000000-0000-0000-0000-000000000001',now()-interval '2 hours');
		INSERT INTO assessment_assignment_classes(assignment_id,class_id,created_at) VALUES
			('10000000-0000-0000-0000-000000000022','10000000-0000-0000-0000-000000000018',now()-interval '2 hours'),
			('10000000-0000-0000-0000-000000000027','10000000-0000-0000-0000-000000000019',now()-interval '2 hours'),
			('10000000-0000-0000-0000-000000000028','10000000-0000-0000-0000-000000000006',now()-interval '2 hours');

		INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,status,started_at,submitted_at)
		SELECT ('10000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,
			('10000000-0000-0000-0000-'||lpad(assessment::text,12,'0'))::uuid,
			1,'10000000-0000-0000-0000-000000000001',
			('10000000-0000-0000-0000-'||lpad(assignment::text,12,'0'))::uuid,
			attempt_status,now()-interval '1 hour',
			CASE WHEN attempt_status='submitted' THEN now()-interval '45 minutes' END
		FROM (VALUES
			(31,15,21,'submitted'), (32,15,22,'submitted'), (33,15,23,'submitted'),
			(34,15,24,'submitted'), (35,15,25,'submitted'), (36,15,NULL,'submitted'),
			(37,15,26,'submitted'), (38,15,21,'submitted'), (39,15,27,'submitted'),
			(40,15,21,'in_progress'), (41,17,NULL,'submitted'), (42,15,28,'submitted')
		) AS fixture(n,assessment,assignment,attempt_status);
		INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,finalized_at)
			SELECT id,assessment_id,assessment_version,student_id,submitted_at FROM assessment_attempts
			WHERE status='submitted' AND id<>'10000000-0000-0000-0000-000000000038';

		INSERT INTO mastery_evidence(id,student_id,subject_id,assessment_id,assessment_version,source_attempt_id,
					self_attempt_id,evidence_type,answered,is_correct,occurred_at)
			SELECT uuidv7(),student_id,'10000000-0000-0000-0000-000000000010',assessment_id,
				assessment_version,id,NULL,'assessment',true,
				id IN ('10000000-0000-0000-0000-000000000031','10000000-0000-0000-0000-000000000032'),now()
			FROM assessment_attempts;
		INSERT INTO mastery_evidence(id,student_id,subject_id,assessment_id,assessment_version,source_attempt_id,
					self_attempt_id,evidence_type,answered,is_correct,occurred_at)
		VALUES
			(uuidv7(),'10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000010',
			 '10000000-0000-0000-0000-000000000016',1,uuidv7(),NULL,'assessment',true,false,now()),
			(uuidv7(),'10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000010',
			 NULL,NULL,NULL,uuidv7(),'remediation',true,false,now());
		-- Learner A also belongs to school B without a current class there.
		-- The same staff may teach/supervise a class at B, but cannot use
		-- A's cohort membership at A as authority for this B result.
		INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES
			(uuidv7(),'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','student','active'),
			(uuidv7(),'10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000008','supervisor','active');
		INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,class_id,scope_type,status) VALUES
			('10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000006','class','active');
		INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,status,targets_entire_school)
			VALUES ('10000000-0000-0000-0000-000000000029','10000000-0000-0000-0000-000000000016',1,
			 '10000000-0000-0000-0000-000000000004','active',true);
		INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,status,started_at,submitted_at)
			VALUES ('10000000-0000-0000-0000-000000000043','10000000-0000-0000-0000-000000000016',1,
			 '10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000029','submitted',now(),now());
		INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,finalized_at)
			VALUES ('10000000-0000-0000-0000-000000000043','10000000-0000-0000-0000-000000000016',1,
				'10000000-0000-0000-0000-000000000001',now());
		INSERT INTO mastery_evidence(id,student_id,subject_id,assessment_id,assessment_version,source_attempt_id,
					self_attempt_id,evidence_type,answered,is_correct,occurred_at)
			VALUES (uuidv7(),'10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000010',
				 '10000000-0000-0000-0000-000000000016',1,'10000000-0000-0000-0000-000000000043',NULL,'assessment',true,false,now());
		INSERT INTO mastery_evidence_skills(evidence_id,skill_id)
			SELECT id,'10000000-0000-0000-0000-000000000011' FROM mastery_evidence;
	`)
	if err != nil {
		t.Fatal(err)
	}

	t.Run("school intervention uses disjoint exam windows", func(t *testing.T) {
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		var boundary time.Time
		if err := tx.QueryRow(ctx, "SELECT now()-interval '40 minutes'").Scan(&boundary); err != nil {
			t.Fatal(err)
		}
		_, err = tx.Exec(ctx, `
			CREATE TEMP TABLE assessment_version_questions AS
			    SELECT * FROM public.assessment_version_questions WITH NO DATA;
			UPDATE assessment_versions SET assessment_kind='normal',normal_mode='exam';
			UPDATE assessment_attempts SET started_at=now()-interval '20 minutes',submitted_at=now()-interval '10 minutes'
			    WHERE id='10000000-0000-0000-0000-000000000033';
			UPDATE assessment_results r SET finalized_at=a.submitted_at FROM assessment_attempts a WHERE r.attempt_id=a.id;
			INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,status,started_at,submitted_at)
			    SELECT fixture.id,assessment_id,assessment_version,student_id,assignment_id,status,
			        now()-fixture.age,now()-interval '5 minutes'
			    FROM assessment_attempts
			    CROSS JOIN (VALUES ('10000000-0000-0000-0000-000000000048'::uuid,interval '15 minutes'),
			                       ('10000000-0000-0000-0000-000000000049'::uuid,interval '50 minutes')) fixture(id,age)
			    WHERE assessment_attempts.id='10000000-0000-0000-0000-000000000033';
			INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,finalized_at)
			    SELECT id,assessment_id,assessment_version,student_id,submitted_at FROM assessment_attempts
			    WHERE id IN ('10000000-0000-0000-0000-000000000048','10000000-0000-0000-0000-000000000049');
			INSERT INTO mastery_evidence(id,student_id,subject_id,assessment_id,assessment_version,source_attempt_id,evidence_type,answered,is_correct,occurred_at)
			    SELECT uuidv7(),student_id,'10000000-0000-0000-0000-000000000010',assessment_id,assessment_version,id,'assessment',true,true,submitted_at
			    FROM assessment_attempts WHERE id IN ('10000000-0000-0000-0000-000000000048','10000000-0000-0000-0000-000000000049');
			INSERT INTO mastery_evidence_skills(evidence_id,skill_id)
			    SELECT id,'10000000-0000-0000-0000-000000000011' FROM mastery_evidence
			    WHERE source_attempt_id IN ('10000000-0000-0000-0000-000000000048','10000000-0000-0000-0000-000000000049');
			UPDATE mastery_evidence SET path_id='10000000-0000-0000-0000-000000000012',
			    question_id=CASE WHEN source_attempt_id='10000000-0000-0000-0000-000000000048'
			                     THEN '10000000-0000-0000-0000-000000000031' ELSE COALESCE(source_attempt_id,id) END,
			    question_version=1;
			UPDATE mastery_evidence SET is_correct=(source_attempt_id='10000000-0000-0000-0000-000000000031'
			                                  OR source_attempt_id='10000000-0000-0000-0000-000000000033')
			    WHERE source_attempt_id IN ('10000000-0000-0000-0000-000000000031','10000000-0000-0000-0000-000000000032',
			                                '10000000-0000-0000-0000-000000000033');
			INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version)
			    SELECT DISTINCT assessment_id,assessment_version,question_id,question_version
			    FROM mastery_evidence WHERE assessment_id IS NOT NULL;
		`)
		if err != nil {
			t.Fatal(err)
		}
		target := learning.SchoolIntervention{
			StudentID: "10000000-0000-0000-0000-000000000001", SchoolID: "10000000-0000-0000-0000-000000000003",
			PathID: "10000000-0000-0000-0000-000000000012", SubjectID: "10000000-0000-0000-0000-000000000010",
			SkillID: "10000000-0000-0000-0000-000000000011", ActivatedAt: &boundary,
		}
		before, after, err := readSchoolInterventionEvidence(ctx, tx, target)
		if err != nil || before.EvidenceCount != 2 || before.Correct != 1 || after.EvidenceCount != 1 || after.Correct != 1 {
			t.Fatalf("school exam windows before=%+v after=%+v error=%v", before, after, err)
		}
		if _, err := tx.Exec(ctx, "UPDATE assessment_versions SET normal_mode='practice'"); err != nil {
			t.Fatal(err)
		}
		before, after, err = readSchoolInterventionEvidence(ctx, tx, target)
		if err != nil || before.EvidenceCount != 0 || after.EvidenceCount != 0 ||
			before.Accuracy != nil || after.Accuracy != nil {
			t.Fatalf("assigned practice entered the comparison: before=%+v after=%+v error=%v", before, after, err)
		}
	})

	service := learningapp.NewEvidenceService(New(db))
	teacher := identity.User{ID: "10000000-0000-0000-0000-000000000007", Roles: []identity.Role{identity.RoleTeacher}}
	supervisor := identity.User{ID: "10000000-0000-0000-0000-000000000008", Roles: []identity.Role{identity.RoleSupervisor}}
	director := identity.User{ID: "10000000-0000-0000-0000-000000000009", Roles: []identity.Role{identity.RoleSchoolAdmin}}
	q := learning.LearningEvidenceQuery{
		Source: "school_assessment", SubjectID: "10000000-0000-0000-0000-000000000010",
		SchoolID: "10000000-0000-0000-0000-000000000003", ClassID: "10000000-0000-0000-0000-000000000005",
	}
	for _, actor := range []identity.User{teacher, supervisor, director} {
		report, err := service.Read(ctx, actor, q)
		if err != nil || report.Total != 1 || len(report.Students) != 1 || len(report.Students[0].Skills) != 1 {
			t.Fatalf("school evidence for %v: %+v %v", actor.Roles, report, err)
		}
		skill := report.Students[0].Skills[0]
		if skill.Questions != 3 || skill.Correct != 2 || skill.Tests != 3 {
			t.Fatalf("expected only exact same-school assigned results, including closed historical and whole-school evidence: %+v", skill)
		}
	}

	// Combined scope preserves both class and whole-school roster authority,
	// while binding each learner's evidence to coverage in its source school.
	allSchools := q
	allSchools.SchoolID, allSchools.ClassID = "", ""
	for _, actor := range []identity.User{teacher, supervisor} {
		report, err := service.Read(ctx, actor, allSchools)
		if err != nil || report.Total != 2 {
			t.Fatalf("combined school rosters for %v: %+v %v", actor.Roles, report, err)
		}
		found := false
		for _, student := range report.Students {
			if student.ID != "10000000-0000-0000-0000-000000000001" {
				continue
			}
			found = true
			if len(student.Skills) != 1 || student.Skills[0].Tests != 3 {
				t.Fatalf("same learner's result from the other school entered %v's report: %+v", actor.Roles, student)
			}
		}
		if !found {
			t.Fatalf("authorized School A learner missing for %v", actor.Roles)
		}
	}

	// A whole-school grant to the supervisor legitimately includes A's second
	// result even though A is not on a current School B class roster.
	if _, err := db.Exec(ctx, "UPDATE pg_temp.school_supervisor_scopes SET scope_type='school',class_id=NULL WHERE school_id='10000000-0000-0000-0000-000000000004'"); err != nil {
		t.Fatal(err)
	}
	report, err := service.Read(ctx, supervisor, allSchools)
	if err != nil || report.Total != 2 || len(report.Students) != 2 ||
		len(report.Students[0].Skills) != 1 || report.Students[0].Skills[0].Tests != 4 {
		t.Fatalf("whole-school delegation lost same-school authorized results: %+v %v", report, err)
	}

	outsideSubject := q
	outsideSubject.SubjectID = "10000000-0000-0000-0000-000000000044"
	if _, err := service.Read(ctx, teacher, outsideSubject); !errors.Is(err, learningapp.ErrForbidden) {
		t.Fatalf("teacher reached an unassigned subject in their own class: %v", err)
	}

	q.Source = "platform_self_study"
	report, err = service.Read(ctx, teacher, q)
	if err != nil || len(report.Students) != 1 || len(report.Students[0].Skills) != 1 {
		t.Fatalf("self evidence: %+v %v", report, err)
	}
	skill := report.Students[0].Skills[0]
	if skill.Questions != 2 || skill.Correct != 0 || skill.Tests != 2 {
		t.Fatalf("platform source should retain the independent platform test and self attempt: %+v", skill)
	}
	q.ClassID = "10000000-0000-0000-0000-000000000006"
	if _, err := service.Read(ctx, teacher, q); !errors.Is(err, learningapp.ErrForbidden) {
		t.Fatalf("cross-school class was accepted: %v", err)
	}
	q.ClassID = ""
	if _, err := db.Exec(ctx, "UPDATE pg_temp.school_contract_modules SET enabled=false"); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Read(ctx, director, q); !errors.Is(err, learningapp.ErrForbidden) {
		t.Fatalf("director with revoked contract module was accepted: %v", err)
	}

	// The actual entry point must bind authorization, roster and evidence to
	// the same read-only snapshot. Separate pool queries see an empty fixture.
	for _, table := range []string{"teaching_assignments", "class_memberships", "mastery_evidence"} {
		if _, err := db.Exec(ctx, "ALTER TABLE pg_temp."+table+" RENAME TO "+table+"_fixture"); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(ctx, "CREATE TEMP VIEW "+table+" AS SELECT * FROM "+table+"_fixture "+
			"WHERE current_setting('transaction_isolation')='repeatable read' AND current_setting('transaction_read_only')='on'"); err != nil {
			t.Fatal(err)
		}
	}
	q.Source = "school_assessment"
	q.ClassID = "10000000-0000-0000-0000-000000000005"
	snapshot, err := service.Read(ctx, teacher, q)
	if err != nil || len(snapshot.Students) != 1 || len(snapshot.Students[0].Skills) != 1 ||
		snapshot.Students[0].Skills[0].Tests != 3 {
		t.Fatalf("school evidence was not read in one repeatable read-only snapshot: %+v %v", snapshot, err)
	}
}
