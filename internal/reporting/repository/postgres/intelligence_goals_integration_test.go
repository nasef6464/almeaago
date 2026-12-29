package postgres

import (
	"context"
	"fmt"
	"github.com/jackc/pgx/v5/pgxpool"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"os"
	"testing"
	"time"
)

func TestIntelligenceGoalsPublishedDraftAndPlanSuppressionPostgres(t *testing.T) {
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
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	id := func(sql string, args ...any) string {
		t.Helper()
		var v string
		if err := tx.QueryRow(ctx, sql, args...).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	path := id(`INSERT INTO paths(code,name) VALUES('G4-G-P','Path') RETURNING id::text`)
	sub := id(`INSERT INTO subjects(path_id,code,name) VALUES($1,'G4-G-S','Subject') RETURNING id::text`, path)
	other := id(`INSERT INTO subjects(path_id,code,name) VALUES($1,'G4-G-O','Other') RETURNING id::text`, path)
	sk := id(`INSERT INTO skills(subject_id,code,name,kind) VALUES($1,'G4-G-SK','Skill','main') RETURNING id::text`, sub)
	otherSk := id(`INSERT INTO skills(subject_id,code,name,kind) VALUES($1,'G4-G-OSK','Other skill','main') RETURNING id::text`, other)
	admin := id(`INSERT INTO users(email,name,password_hash) VALUES('g4-goal-owner@example.invalid','Owner','fixture') RETURNING id::text`)
	exec(`INSERT INTO user_roles(user_id,role) VALUES($1,'admin')`, admin)
	const goal = "60000000-0000-4000-8000-000000000001"
	now := time.Now().UTC()
	for _, version := range []string{"v1", "v2"} {
		exec(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days) VALUES($1,$2,$3,'shadow-v1',3,60)`, goal, version, path)
		exec(`INSERT INTO readiness_goal_skills(goal_id,version,skill_id,subject_id,weight) VALUES($1,$2,$3,$4,1),($1,$2,$5,$6,1)`, goal, version, sk, sub, otherSk, other)
	}
	exec(`UPDATE readiness_goal_versions SET published_at=$1,published_by=$2 WHERE goal_id=$3 AND version='v1'`, now.Add(-time.Hour), admin, goal)
	repo := &ReportRepository{db: tx}
	q := reporting.IntelligenceGoalsQuery{PathID: path, SubjectID: sub, Page: 1, Limit: 1, AsOf: now}
	out, err := repo.IntelligenceGoals(ctx, q)
	if err != nil || len(out.Items) != 1 || out.PublishedVersions != 1 || out.DraftVersions != 1 || out.Items[0].Version != "v1" || out.Items[0].TotalTargetSkills != 2 || out.Items[0].SubjectTargetSkills != 1 || !out.HasMore || !out.PlansSuppressed || out.ActivePlans != nil {
		t.Fatalf("initial %+v %v", out, err)
	}
	school := id(`INSERT INTO schools(code,name) VALUES('G4-G-BIG','G4 Big School') RETURNING id::text`)
	small := id(`INSERT INTO schools(code,name) VALUES('G4-G-SMALL','G4 Small School') RETURNING id::text`)
	class := id(`INSERT INTO classes(school_id,code,name) VALUES($1,'G4-C','Class') RETURNING id::text`, school)
	smallClass := id(`INSERT INTO classes(school_id,code,name) VALUES($1,'G4-C','Small class') RETURNING id::text`, small)
	for n := 0; n < 10; n++ {
		student := id(`INSERT INTO users(email,name,password_hash) VALUES($1,'Student','fixture') RETURNING id::text`, fmt.Sprintf("g4-goal-student-%d@example.invalid", n))
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,'student')`, student)
		plan := id(`INSERT INTO study_plans(student_id,name,path_id,start_date,end_date) VALUES($1,'Plan',$2,current_date,current_date+10) RETURNING id::text`, student, path)
		exec(`INSERT INTO study_plan_subjects(plan_id,subject_id) VALUES($1,$2)`, plan, sub)
		exec(`INSERT INTO school_memberships(school_id,user_id,role) VALUES($1,$2,'student')`, school, student)
		exec(`INSERT INTO school_interventions(school_id,class_id,student_id,path_id,subject_id,skill_id,study_plan_id,assigned_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, school, class, student, path, sub, sk, plan, admin)
		if n == 0 {
			exec(`UPDATE school_interventions SET outcome_evidence_count=5,outcome_correct=4,outcome_accuracy=80,outcome_measured_at=now() WHERE student_id=$1 AND school_id=$2`, student, school)
			exec(`INSERT INTO school_memberships(school_id,user_id,role) VALUES($1,$2,'student')`, small, student)
			exec(`INSERT INTO school_interventions(school_id,class_id,student_id,path_id,subject_id,skill_id,study_plan_id,assigned_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, small, smallClass, student, path, sub, sk, plan, admin)
		}

	}
	q.Page = 2
	out, err = repo.IntelligenceGoals(ctx, q)
	if err != nil || out.HasMore || len(out.Items) != 1 || out.Items[0].Version != "v2" || out.Items[0].PublishedAt != nil || out.PlansSuppressed || out.ActivePlanStudents == nil || *out.ActivePlanStudents != 10 || out.ActivePlans == nil || *out.ActivePlans != 10 || out.UpcomingMinutes == nil || *out.UpcomingMinutes != 0 {
		t.Fatalf("plans %+v %v", out, err)
	}
	heldQ := q
	heldQ.SuppressLearnerMetrics = true
	heldGoals, err := repo.IntelligenceGoals(ctx, heldQ)
	if err != nil || !heldGoals.PlansSuppressed || heldGoals.ActivePlanStudents != nil || heldGoals.ActivePlans != nil || heldGoals.UpcomingMinutes != nil || len(heldGoals.Items) != 1 {
		t.Fatalf("held goals %+v %v", heldGoals, err)
	}
	for _, days := range []int{30, 60, 90} {
		heldSchools, err := repo.IntelligenceSchools(ctx, reporting.IntelligenceSchoolsQuery{IntelligenceQuery: reporting.IntelligenceQuery{PathID: path, SubjectID: sub, Days: days, AsOf: time.Now().UTC().Add(time.Second), SuppressLearnerMetrics: true}, Page: 1, Limit: 50})
		if err != nil {
			t.Fatal(err)
		}
		for _, row := range heldSchools.Items {
			if !row.Suppressed || row.InterventionStudents != nil || row.Interventions != nil || row.StudentsWithRecordedOutcome != nil || row.StudentsWithoutRecordedOutcome != nil {
				t.Fatalf("held schools leaked %+v", row)
			}
		}
	}
	schoolReport, err := repo.IntelligenceSchools(ctx, reporting.IntelligenceSchoolsQuery{IntelligenceQuery: reporting.IntelligenceQuery{PathID: path, SubjectID: sub, Days: 30, AsOf: time.Now().UTC().Add(time.Second)}, Page: 1, Limit: 50})
	if err != nil {
		t.Fatal(err)
	}
	var bigRow, smallRow *reporting.IntelligenceSchoolRow
	for i := range schoolReport.Items {
		row := &schoolReport.Items[i]
		if row.SchoolID == school {
			bigRow = row
		}
		if row.SchoolID == small {
			smallRow = row
		}
	}
	if bigRow == nil || bigRow.Suppressed || bigRow.InterventionStudents == nil || *bigRow.InterventionStudents != 10 || bigRow.Interventions == nil || *bigRow.Interventions != 10 || bigRow.StudentsWithRecordedOutcome != nil || bigRow.StudentsWithoutRecordedOutcome != nil {
		t.Fatalf("big %+v", bigRow)
	}
	if smallRow == nil || !smallRow.Suppressed || smallRow.InterventionStudents != nil || smallRow.Interventions != nil || smallRow.StudentsWithRecordedOutcome != nil || smallRow.StudentsWithoutRecordedOutcome != nil {
		t.Fatalf("small %+v", smallRow)
	}

}
